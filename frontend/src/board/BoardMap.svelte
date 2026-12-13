<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { board, type BoardData, type BoardNode } from "./board";
  import {
    buildBoardEdges,
    groupColor,
    LAYOUT_MIN_NODE_DISTANCE,
    layoutById,
    layoutViewBox,
    nodeDisplayLabel,
    playerShipColor,
  } from "./boardLayout";
  import {
    parseViewBox,
    viewBoxString,
    type Viewport,
  } from "./boardViewport";
  import { shouldShowNodeLabel, showsMapLabel } from "./boardLabels";
  import { NODE_NAMES } from "./nodeNames";
  import { gasGiantMarkers, SOL_MARKER, type GasGiantMarker } from "./gasGiants";
  import {
    bodyDiskRadius,
    locationIconFill,
    locationIconPath,
    locationIconScale,
    FUEL_DEPOT_PATH,
    markerTop,
    ownerRingRadius,
    usesDeedMarker,
  } from "./nodeMarkers";
  import RocketShip from "./RocketShip.svelte";
  import ShipBreakupWreck from "./ShipBreakupWreck.svelte";
  import {
    eliminationBreakupTriggersForEvents,
    shouldAnimateEliminationBreakup,
  } from "./eliminationBreakupModel";
  import { playSoundEffect } from "../audio/soundEffects";
  import { shipRingOffset } from "./shipPlacement";
  import { runShipBreakupPreview } from "./shipBreakupPreview";
  import type { ShipPose } from "./shipMotion";
  import {
    SHIP_FOCUS_WIDTH_SVG,
    viewportFitInArea,
    viewportFocusOnPoint,
    type MapInsets,
  } from "../layout/gameLayout";
  import { orreryLayoutMeta } from "./boardLayout";
  import { createMapViewportControls } from "./mapViewportControls";
  import { createShipAnimator } from "./shipAnimator";
  import { openingMoveOrigins } from "./openingReplay";
  import type { DeedRow, GameEvent, PlayerRow } from "../api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
    data?: BoardData;
    landingChoices?: string[];
    overlayInsets?: MapInsets;
    fitTick?: number;
    mobileMap?: boolean;
    currentPlayerId?: string;
    viewerId?: string;
    gameId?: string;
    events?: GameEvent[];
    onAnimationPlayerChange?: (playerId: string) => void;
    onOpenDeed?: (nodeId: string) => void;
  }

  let {
    players,
    deeds,
    data = board,
    landingChoices = [],
    overlayInsets = { left: 0, right: 0, top: 0, bottom: 0 },
    fitTick = 0,
    mobileMap = false,
    currentPlayerId = "",
    viewerId = "",
    gameId = "",
    events = [],
    onAnimationPlayerChange,
    onOpenDeed,
  }: Props = $props();

  const positions = layoutById();
  const giants = gasGiantMarkers();
  const baseViewport = parseViewBox(layoutViewBox(48));
  const orbitSquash = orreryLayoutMeta?.orbit_squash ?? 0.5;
  const planetOrbits = orreryLayoutMeta
    ? Object.entries(orreryLayoutMeta.orbit_rx)
    : [];
  const skyStars = $derived.by(() => {
    if (!orreryLayoutMeta) return [] as { x: number; y: number; r: number; o: number }[];
    const [vx, vy, vw, vh] = layoutViewBox(44).split(/\s+/).map(Number);
    const out: { x: number; y: number; r: number; o: number }[] = [];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 140; i++) {
      out.push({
        x: vx + rnd() * vw,
        y: vy + rnd() * vh,
        r: rnd() * 0.9 + 0.3,
        o: rnd() * 0.35 + 0.08,
      });
    }
    return out;
  });
  const edges = $derived(buildBoardEdges(data.nodes));
  const boardNodesById = $derived(new Map(data.nodes.map((node) => [node.id, node])));
  const choiceSet = $derived(new Set(landingChoices));

  let viewport = $state<Viewport>({ ...baseViewport });
  let mapWidthPx = $state(0);
  let svgEl: SVGSVGElement | undefined = $state();
  let hoveredNodeId = $state<string | null>(null);

  let shipPoses = $state<Record<string, ShipPose>>({});
  let motionPaused = $state(false);
  let playbackDeeds = $state<Record<string, DeedRow> | null>(null);
  let animatingPlayerId = $state("");
  interface BreakupEntry {
    key: string;
    playerId: string;
    nodeId: string;
    /** pending = cue delay or doomed flight, ship still drawn; wreck = ship hidden + wreck animating; holding = post-wreck hold (preview only). */
    phase: "pending" | "wreck" | "holding";
    /** True once the elimination sound cue's scheduled delay has elapsed. */
    wreckReady: boolean;
    /** Preview entries are released by the preview restore, not the wreck's onDone. */
    preview: boolean;
    x: number;
    y: number;
    seed: number;
  }

  // A breaking ship keeps its ring slot until its entry is released so the
  // other ships on the node don't reflow across the wreck.
  let breakups = $state<BreakupEntry[]>([]);

  let breakupLogGameId = "";
  let breakupLogCursor = -1;
  const breakupTimers: ReturnType<typeof setTimeout>[] = [];
  let previewCancel: (() => void) | null = null;
  let previewSequence = 0;

  const mapDeeds = $derived(playbackDeeds ?? deeds);
  const presentedCurrentPlayerId = $derived(animatingPlayerId || currentPlayerId);
  const viewBox = $derived(viewBoxString(viewport));
  const showGiantNames = $derived(shouldShowNodeLabel(viewport, mapWidthPx));

  interface DrawnShip {
    id: string;
    name: string;
    pose: ShipPose;
    index: number;
    total: number;
    hidden: boolean;
  }

  const drawnShips = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- scratch map, not state
    const byNode = new Map<string, DrawnShip[]>();
    for (const player of players) {
      if (player.eliminated || !player.node_id) continue;
      const pose = shipPoses[player.id] ?? { nodeId: player.node_id, hopping: false };
      const list = byNode.get(pose.nodeId) ?? [];
      list.push({
        id: player.id,
        name: player.name,
        pose,
        index: 0,
        total: 0,
        hidden: false,
      });
      byNode.set(pose.nodeId, list);
    }
    for (const breakup of breakups) {
      const hidden = breakup.phase !== "pending";
      // A pending ship is drawn wherever its pose is, so a doomed ship still
      // en route to the node it loses on hops across the map like a normal
      // move. Once it explodes it keeps its ring slot on that node instead.
      const pose = shipPoses[breakup.playerId] ?? {
        nodeId: breakup.nodeId,
        hopping: false,
      };
      const nodeId = hidden ? breakup.nodeId : pose.nodeId;
      const list = byNode.get(nodeId) ?? [];
      const existing = list.find((ship) => ship.id === breakup.playerId);
      if (existing) {
        existing.hidden ||= hidden;
      } else {
        list.push({
          id: breakup.playerId,
          name: breakup.playerId,
          pose,
          index: 0,
          total: 0,
          hidden,
        });
        byNode.set(nodeId, list);
      }
    }
    const out: DrawnShip[] = [];
    for (const [, list] of byNode) {
      list.sort((a, b) => a.id.localeCompare(b.id));
      list.forEach((ship, index) => {
        ship.index = index;
        ship.total = list.length;
        out.push(ship);
      });
    }
    return out;
  });

  const shipAnimator = createShipAnimator({
    getPlayers: () => players,
    getEvents: () => events,
    getDeeds: () => deeds,
    getShipPoses: () => shipPoses,
    setShipPoses: (poses) => {
      shipPoses = poses;
    },
    isMotionPaused: () => motionPaused,
    setPlaybackDeeds: (next) => {
      playbackDeeds = next;
    },
    setAnimatingPlayerId: (playerId) => {
      animatingPlayerId = playerId;
    },
    getDoomedNodes: () => {
      const doomed: Record<string, string> = {};
      for (const breakup of breakups) {
        if (!breakup.preview) doomed[breakup.playerId] = breakup.nodeId;
      }
      return doomed;
    },
    onAnimationPlayerChange: (playerId) => onAnimationPlayerChange?.(playerId),
  });

  // A brand-new game whose log is only the opening AI turns replays those
  // moves instead of snapping straight to the finished snapshot.
  untrack(() => {
    const startNodeId = data.nodes.find((node) => node.start)?.id ?? "";
    shipAnimator.snapToPlayers(
      openingMoveOrigins(events, players, startNodeId) ?? {},
    );
  });

  $effect(() => {
    // Track the snapshot, not the animation's own pose writes. Reserving the
    // origin synchronously keeps the destination out of the first frame.
    const list = players;
    untrack(() => shipAnimator.sync(list));
  });

  function nodeClickAction(node: BoardNode): "deed" | null {
    const hasCard =
      node.deed ||
      node.start ||
      node.kind === "space" ||
      node.kind === "space_bar" ||
      node.kind.startsWith("well_");
    return hasCard && onOpenDeed ? "deed" : null;
  }

  function nodeFromTarget(target: EventTarget | null): BoardNode | null {
    const element = target as Element | null;
    const nodeId = element?.closest(".node")?.getAttribute("data-node-id");
    return nodeId ? (boardNodesById.get(nodeId) ?? null) : null;
  }

  function handleNodeActivate(node: BoardNode) {
    if (viewportControls.shouldSuppressClick()) return;
    if (nodeClickAction(node) === "deed") onOpenDeed?.(node.id);
  }

  function handleGiantActivate(giant: GasGiantMarker) {
    if (viewportControls.shouldSuppressClick()) return;
    onOpenDeed?.(giant.id);
  }

  export function nodeClientPoint(nodeId: string): { x: number; y: number } | null {
    const giant = giants.find((entry) => entry.id === nodeId);
    const pos = positions.get(nodeId) ?? (giant ? { x: giant.cx, y: giant.cy } : undefined);
    if (!pos || !svgEl) return null;
    const box = svgEl.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    const relX = (pos.x - viewport.x) / viewport.width;
    const relY = (pos.y - viewport.y) / viewport.height;
    return {
      x: box.left + relX * box.width,
      y: box.top + relY * box.height,
    };
  }

  function rect(): DOMRect {
    return svgEl?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
  }

  const viewportControls = createMapViewportControls({
    getViewport: () => viewport,
    setViewport: (next) => {
      viewport = next;
    },
    rect,
    interactiveTarget: (target) => {
      const element = target as Element | null;
      if (element?.closest(".giant")) return Boolean(onOpenDeed);
      const node = nodeFromTarget(target);
      return node ? nodeClickAction(node) !== null : false;
    },
    syncMapWidth,
  });

  function syncMapWidth() {
    mapWidthPx = rect().width;
  }

  function fitToVisibleArea() {
    const box = rect();
    const mapSize = { width: box.width, height: box.height };
    viewport = viewportFitInArea(baseViewport, mapSize, overlayInsets);
    syncMapWidth();
  }

  export function zoomIn() {
    viewportControls.zoomBy(1.2);
  }

  export function zoomOut() {
    viewportControls.zoomBy(1 / 1.2);
  }

  export function resetView() {
    fitToVisibleArea();
  }

  export function focusShip(playerId: string) {
    const ship = drawnShips.find((row) => row.id === playerId && !row.hidden);
    const nodeId =
      ship?.pose.nodeId ?? players.find((p) => p.id === playerId)?.node_id;
    const pos = nodeId ? positions.get(nodeId) : undefined;
    if (!nodeId || !pos) return;
    const node = boardNodesById.get(nodeId);
    const off = ship
      ? shipRingOffset(ship.index, ship.total, Boolean(node?.deed))
      : { dx: 0, dy: 0 };
    const box = rect();
    viewport = viewportFocusOnPoint(
      { x: pos.x + off.dx, y: pos.y + off.dy },
      { width: box.width, height: box.height },
      overlayInsets,
      SHIP_FOCUS_WIDTH_SVG,
    );
    syncMapWidth();
  }

  onMount(() => {
    const onVis = () => {
      motionPaused = document.hidden;
    };
    document.addEventListener("visibilitychange", onVis);
    onVis();
    return () => document.removeEventListener("visibilitychange", onVis);
  });

  function clearShipBreakupPreview() {
    previewCancel?.();
    previewCancel = null;
    breakups = breakups.filter((breakup) => !breakup.preview);
  }

  /** Moves a breakup entry to its ship's ring slot and starts the wreck. */
  function startBreakupWreck(key: string) {
    const breakup = breakups.find((row) => row.key === key);
    if (!breakup) return;
    const pos = positions.get(breakup.nodeId);
    if (!pos) {
      breakups = breakups.filter((row) => row.key !== key);
      return;
    }
    const node = boardNodesById.get(breakup.nodeId);
    const ship = drawnShips.find(
      (s) => s.id === breakup.playerId && s.pose.nodeId === breakup.nodeId,
    );
    const off = shipRingOffset(ship?.index ?? 0, ship?.total ?? 1, Boolean(node?.deed));
    breakup.x = pos.x + off.dx;
    breakup.y = pos.y + off.dy;
    breakup.phase = "wreck";
  }

  export function previewShipBreakup(playerId: string) {
    const player = players.find((row) => row.id === playerId);
    if (!player || player.eliminated || !player.node_id) return;

    const sequence = ++previewSequence;
    clearShipBreakupPreview();
    previewSequence = sequence;
    const wreckKey = `preview-breakup-${sequence}-${playerId}`;

    previewCancel = runShipBreakupPreview({
      onHideShipAndBreakup: () => {
        if (previewSequence !== sequence) return;
        breakups = [
          ...breakups,
          {
            key: wreckKey,
            playerId,
            nodeId: player.node_id!,
            phase: "wreck",
            wreckReady: false,
            preview: true,
            x: 0,
            y: 0,
            seed: sequence,
          },
        ];
        startBreakupWreck(wreckKey);
        playSoundEffect("elimination");
      },
      onRestoreShip: () => {
        if (previewSequence !== sequence) return;
        breakups = breakups.filter((breakup) => breakup.key !== wreckKey);
        previewCancel = null;
      },
    });
  }

  onDestroy(() => {
    shipAnimator.destroy();
    clearShipBreakupPreview();
    for (const timer of breakupTimers) clearTimeout(timer);
    breakupTimers.length = 0;
  });

  $effect(() => {
    const log = events;
    if (breakupLogGameId !== gameId) {
      breakupLogGameId = gameId;
      breakupLogCursor = log.length;
      return;
    }
    const previousCursor = breakupLogCursor;
    if (previousCursor < 0 || previousCursor > log.length) {
      breakupLogCursor = log.length;
      return;
    }
    const appended = log.slice(previousCursor);
    breakupLogCursor = log.length;
    if (appended.length === 0) return;
    const priorEvent = previousCursor > 0 ? log[previousCursor - 1] : undefined;
    const triggers = eliminationBreakupTriggersForEvents(
      appended,
      viewerId,
      priorEvent ? [priorEvent] : [],
      previousCursor,
    );
    if (
      !shouldAnimateEliminationBreakup(
        triggers.length,
        typeof document !== "undefined" && document.hidden,
      )
    ) {
      return;
    }
    const trigger = triggers[0];
    const key = `breakup-${trigger.logIndex}-${trigger.playerId}`;
    breakups = [
      ...breakups,
      {
        key,
        playerId: trigger.playerId,
        nodeId: trigger.nodeId,
        phase: "pending",
        wreckReady: false,
        preview: false,
        x: 0,
        y: 0,
        seed: trigger.logIndex,
      },
    ];
    // With a pending breakup the animator flies the eliminated ship to the
    // node it loses on; the wreck waits for that flight and the cue delay.
    untrack(() => shipAnimator.sync());
    const timer = setTimeout(() => {
      const entry = breakups.find((row) => row.key === key);
      if (entry) entry.wreckReady = true;
    }, trigger.delayMs);
    breakupTimers.push(timer);
  });

  $effect(() => {
    for (const breakup of breakups) {
      if (
        breakup.preview ||
        breakup.phase !== "pending" ||
        !breakup.wreckReady
      ) {
        continue;
      }
      const pose = shipPoses[breakup.playerId];
      if (pose && (pose.nodeId !== breakup.nodeId || pose.hopping)) continue;
      startBreakupWreck(breakup.key);
    }
  });

  $effect(() => {
    fitTick;
    mobileMap;
    if (!svgEl) return;
    queueMicrotask(() => fitToVisibleArea());
  });

  function nodeRadius(node: BoardNode): number {
    return bodyDiskRadius(node);
  }

  // Invisible click target for small icon markers; sized so neighbors' hit
  // circles can't overlap while the layout's minimum node gap holds.
  const ICON_HIT_RADIUS = LAYOUT_MIN_NODE_DISTANCE / 2 - 1;
</script>

<section class="board-wrap" aria-label="Solar system board">

  <svg
    bind:this={svgEl}
    class="board"
    class:motion-paused={motionPaused}
    viewBox={viewBox}
    role="img"
    aria-label="Barons of Sol flight map"
    onwheel={viewportControls.onWheel}
    onpointerdown={viewportControls.onPointerDown}
    onpointermove={viewportControls.onPointerMove}
    onpointerup={viewportControls.onPointerUp}
    onpointercancel={viewportControls.onPointerUp}
    ontouchstart={viewportControls.onTouchStart}
    ontouchmove={viewportControls.onTouchMove}
    ontouchend={viewportControls.onTouchEnd}
  >
    <defs>
      <filter id="glow-legal" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#3cf2ff" flood-opacity="0.9" />
      </filter>
      <filter id="glow-sun" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="14" />
      </filter>
      <radialGradient id="sungrad">
        <stop offset="0" stop-color="#fff3b0" />
        <stop offset="0.6" stop-color="#ffd43b" />
        <stop offset="1" stop-color="#ff9f1c" />
      </radialGradient>
      <radialGradient id="planet-shade" cx="0.35" cy="0.3" r="0.85">
        <stop offset="0" stop-color="#fff" stop-opacity="0.28" />
        <stop offset="0.55" stop-color="#fff" stop-opacity="0" />
        <stop offset="1" stop-color="#000" stop-opacity="0.35" />
      </radialGradient>
    </defs>
    <rect class="sky" x="-9999" y="-9999" width="19998" height="19998" />
    {#if orreryLayoutMeta}
      <g class="sky-dust" pointer-events="none">
        {#each skyStars as star, index (index)}
          <circle cx={star.x} cy={star.y} r={star.r} fill="#cfe0ff" fill-opacity={star.o} />
        {/each}
      </g>
      <g class="orrery-rings" pointer-events="none">
        {#each planetOrbits as [name, rx] (name)}
          <ellipse class="orbit" cx="0" cy="0" {rx} ry={rx * orbitSquash} />
        {/each}
      </g>
    {/if}
    <g class="sol" pointer-events="none">
      {#if orreryLayoutMeta}
        <circle
          cx={SOL_MARKER.cx}
          cy={SOL_MARKER.cy}
          r={SOL_MARKER.r * 1.5}
          fill="#ffb020"
          opacity="0.5"
          filter="url(#glow-sun)"
        />
      {/if}
      <circle
        cx={SOL_MARKER.cx}
        cy={SOL_MARKER.cy}
        r={SOL_MARKER.r}
        fill={orreryLayoutMeta ? "url(#sungrad)" : "#ffd43b"}
      />
      <text
        class="label body-label"
        class:visible={showGiantNames}
        x={SOL_MARKER.cx}
        y={SOL_MARKER.cy}
        text-anchor="middle"
        dominant-baseline="central"
      >Sol</text>
    </g>
    {#if orreryLayoutMeta}
      {@const mercuryRx = orreryLayoutMeta.orbit_rx.Mercury}
      <path
        class="orbit"
        d={`M ${-mercuryRx} 0 A ${mercuryRx} ${mercuryRx * orbitSquash} 0 0 0 ${mercuryRx} 0`}
        pointer-events="none"
      />
    {/if}
    <g class="edges">
      {#each edges as edge (`${edge.from}-${edge.to}`)}
        {@const a = positions.get(edge.from)}
        {@const b = positions.get(edge.to)}
        {#if a && b}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="edge" />
        {/if}
      {/each}
    </g>
    <g class="giants">
      {#snippet giantVisual(giant: GasGiantMarker)}
        {#if giant.id === "Saturn" && orreryLayoutMeta}
          <ellipse
            class="saturn-ring"
            cx={giant.cx}
            cy={giant.cy}
            rx={giant.r * 2.2}
            ry={giant.r * 0.62}
            transform={`rotate(-14 ${giant.cx} ${giant.cy})`}
          />
        {/if}
        <circle cx={giant.cx} cy={giant.cy} r={giant.r} fill={groupColor(giant.id)} />
        {#if orreryLayoutMeta}
          <circle cx={giant.cx} cy={giant.cy} r={giant.r} fill="url(#planet-shade)" />
        {/if}
        {#if giant.id === "Saturn" && orreryLayoutMeta}
          <path
            class="saturn-ring"
            d={`M ${giant.cx - giant.r * 2.2} ${giant.cy} A ${giant.r * 2.2} ${giant.r * 0.62} 0 0 0 ${giant.cx + giant.r * 2.2} ${giant.cy}`}
            transform={`rotate(-14 ${giant.cx} ${giant.cy})`}
          />
        {/if}
        <text
          class="label body-label"
          class:visible={showGiantNames}
          x={giant.cx}
          y={giant.cy}
          text-anchor="middle"
          dominant-baseline="central"
        >{giant.name}</text>
      {/snippet}
      {#each giants as giant (giant.id)}
        {#if onOpenDeed}
          <g
            class="giant clickable"
            data-giant-id={giant.id}
            role="button"
            tabindex="0"
            aria-label={giant.name}
            onclick={() => handleGiantActivate(giant)}
            onkeydown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleGiantActivate(giant);
              }
            }}
          >
            {@render giantVisual(giant)}
          </g>
        {:else}
          <g class="giant" data-giant-id={giant.id} role="group" aria-label={giant.name}>
            {@render giantVisual(giant)}
          </g>
        {/if}
      {/each}
    </g>
    {#each data.nodes as node (node.id)}
      {@const pos = positions.get(node.id)}
      {#if pos}
        {@const landable = choiceSet.has(node.id)}
        {@const dimmed = choiceSet.size > 0 && !landable}
        {@const clickAction = nodeClickAction(node)}
        {@const hasStation = mapDeeds[node.id]?.has_station}
        {@const ownerId = mapDeeds[node.id]?.owner_id}
        {@const deed = usesDeedMarker(node)}
        {@const disk = deed || node.start}
        {@const shipsHere = drawnShips.filter((s) => s.pose.nodeId === node.id).length}
        {@const r = nodeRadius(node)}
        {@const ownerStroke = ownerId && node.deed ? playerShipColor(ownerId) : null}
        {@const showLabel = showsMapLabel(node.kind) && shouldShowNodeLabel(viewport, mapWidthPx, {
          landable,
          hasShips: shipsHere > 0,
          hovered: hoveredNodeId === node.id,
        })}
        {#snippet nodeMarker()}
          {#if ownerStroke}
            <circle
              r={ownerRingRadius(node)}
              fill="none"
              stroke={ownerStroke}
              stroke-width="3"
              pointer-events="none"
            />
          {/if}
          {#if disk}
            <circle
              r={r}
              fill={groupColor(node.deed?.group ?? "Earth")}
              stroke="#1a1f36"
              stroke-width="1.2"
              opacity="1"
              filter={landable ? "url(#glow-legal)" : undefined}
              class:deed-pointer={clickAction === "deed"}
            />
            {#if orreryLayoutMeta}
              <circle r={r} fill="url(#planet-shade)" pointer-events="none" />
              <circle
                r={r}
                fill="none"
                stroke="#1a1f36"
                stroke-width="1.2"
                pointer-events="none"
              />
            {/if}
          {:else}
            {@const icon = locationIconPath(node.kind, node)}
            <g class:deed-inspect={clickAction === "deed"}>
              {#if clickAction}
                <circle class="node-hit" r={ICON_HIT_RADIUS} fill="transparent" />
              {/if}
              <g transform={`scale(${locationIconScale(node.kind)})`}>
                {#if icon}
                  <path
                    d={icon}
                    fill={locationIconFill(node.kind)}
                    fill-rule="nonzero"
                    stroke="#05070f"
                    stroke-width={node.kind === "space" || node.kind === "space_bar" || node.kind === "well_orbit" || node.kind === "well_pull" ? 0.35 : 0.8}
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    paint-order="stroke fill"
                    filter={landable ? "url(#glow-legal)" : undefined}
                  />
                {/if}
              </g>
            </g>
          {/if}
          {#if showsMapLabel(node.kind)}
          <text
            class="label"
            class:visible={showLabel}
            y={disk ? r + 12 : 14}
            text-anchor="middle"
            pointer-events="none"
          >
            {nodeDisplayLabel(node)}
          </text>
          {/if}
          {#if hasStation}
            <path
              class="depot"
              transform={`translate(0 ${markerTop(node)})`}
              d={FUEL_DEPOT_PATH}
              pointer-events="none"
            />
          {/if}
        {/snippet}
        {#if clickAction}
          <g
            class="node clickable"
            class:landable
            class:dimmed
            data-node-id={node.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            role="button"
            tabindex="0"
            aria-label={NODE_NAMES[node.id] ?? node.id}
            onclick={() => handleNodeActivate(node)}
            onkeydown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleNodeActivate(node);
              }
            }}
            onpointerenter={() => {
              hoveredNodeId = node.id;
            }}
            onpointerleave={() => {
              if (hoveredNodeId === node.id) hoveredNodeId = null;
            }}
          >
            {@render nodeMarker()}
          </g>
        {:else}
          <g
            class="node"
            class:landable
            class:dimmed
            data-node-id={node.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            role="group"
            aria-label={NODE_NAMES[node.id] ?? node.id}
            onpointerenter={() => {
              hoveredNodeId = node.id;
            }}
            onpointerleave={() => {
              if (hoveredNodeId === node.id) hoveredNodeId = null;
            }}
          >
            {@render nodeMarker()}
          </g>
        {/if}
      {/if}
    {/each}
    <g class="ships">
      {#each drawnShips as ship (ship.id)}
        {@const pos = positions.get(ship.pose.nodeId)}
        {#if pos && !ship.hidden}
          {@const node = data.nodes.find((n) => n.id === ship.pose.nodeId)}
          {@const off = shipRingOffset(ship.index, ship.total, Boolean(node?.deed))}
          <RocketShip
            playerId={ship.id}
            playerName={ship.name}
            x={pos.x + off.dx}
            y={pos.y + off.dy}
            current={ship.id === presentedCurrentPlayerId}
            hopping={ship.pose.hopping}
            {motionPaused}
          />
        {/if}
      {/each}
    </g>
    <g class="wrecks" pointer-events="none">
      {#each breakups as breakup (breakup.key)}
        {#if breakup.phase === "wreck"}
          <ShipBreakupWreck
            instanceId={breakup.key}
            playerId={breakup.playerId}
            x={breakup.x}
            y={breakup.y}
            seed={breakup.seed}
            onDone={() => {
              if (breakup.preview) breakup.phase = "holding";
              else breakups = breakups.filter((row) => row.key !== breakup.key);
            }}
          />
        {/if}
      {/each}
    </g>
  </svg>
</section>

<style>
  .board-wrap {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
    height: 100%;
    width: 100%;
  }
  .board {
    width: 100%;
    height: 100%;
    flex: 1;
    min-height: 0;
    display: block;
    background: #060a14;
    touch-action: none;
    cursor: grab;
    user-select: none;
  }
  .board:active {
    cursor: grabbing;
  }
  .sky {
    fill: #060a14;
  }
  .orbit {
    fill: none;
    stroke: #8fb4ff;
    stroke-opacity: 0.16;
    stroke-width: 1;
  }
  .saturn-ring {
    fill: none;
    stroke: #82703f;
    stroke-width: 4;
  }
  .edge {
    stroke: #5c8fd6;
    stroke-width: 1.65;
    stroke-opacity: 0.9;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.35));
  }
  .node {
    transition: opacity 0.2s ease;
  }
  .node.dimmed {
    opacity: 0.3;
  }
  .node .deed-inspect,
  .node .deed-pointer {
    cursor: pointer;
  }
  .node:focus:not(:focus-visible) {
    outline: none;
  }
  .node:focus-visible {
    outline: 2px solid #74c0fc;
    outline-offset: 2px;
  }
  .giant.clickable {
    cursor: pointer;
  }
  .giant:focus:not(:focus-visible) {
    outline: none;
  }
  .giant:focus-visible {
    outline: 2px solid #74c0fc;
    outline-offset: 2px;
  }
  .depot {
    fill: #f4f7ff;
    stroke: #05070f;
    stroke-width: 0.9;
    stroke-linejoin: round;
    paint-order: stroke fill;
  }
  .label {
    font-size: 7.5px;
    fill: #f4f7ff;
    opacity: 0;
    user-select: none;
    paint-order: stroke;
    stroke: #060a14;
    stroke-width: 2.5px;
    transition: opacity 0.15s ease;
  }
  .label.visible {
    opacity: 1;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.55));
  }
  .label.body-label {
    stroke: #3a4763;
  }
  .label.body-label.visible {
    filter: none;
  }
  .board.motion-paused :global(*) {
    animation-play-state: paused !important;
    transition: none !important;
  }
</style>