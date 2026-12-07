<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { board, type BoardData, type BoardNode } from "./board";
  import {
    buildBoardEdges,
    groupColor,
    layoutById,
    layoutViewBox,
    nodeDisplayLabel,
    playerShipColor,
  } from "./boardLayout";
  import {
    exceededDragThreshold,
    panViewport,
    parseViewBox,
    viewBoxString,
    zoomViewportAt,
    type Viewport,
  } from "./boardViewport";
  import { shouldShowNodeLabel, showsMapLabel } from "./boardLabels";
  import { NODE_NAMES } from "./nodeNames";
  import { gasGiantMarkers, SOL_MARKER } from "./gasGiants";
  import {
    bodyDiskRadius,
    locationIconFill,
    locationIconPath,
    locationIconScale,
    markerTop,
    ownerRingRadius,
    usesDeedMarker,
  } from "./nodeMarkers";
  import RocketShip from "./RocketShip.svelte";
  import {
    hopPath,
    hopDurationMs,
    reserveShipOrigins,
    sleepWhileVisible,
    type ShipPose,
  } from "./shipMotion";
  import {
    viewportFitInArea,
    viewportFocusOnPoint,
    type MapInsets,
  } from "../layout/gameLayout";
  import { orreryLayoutMeta } from "./boardLayout";
  import { deedStateBeforeArrival, moveEventIndex, sortMovesByEventOrder } from "../deeds/deedPlayback";
  import { playSoundEffect } from "../audio/soundEffects";
  import type { DeedRow, GameEvent, PlayerRow } from "../api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
    data?: BoardData;
    landingChoices?: string[];
    canPickLanding?: boolean;
    onPickLanding?: (nodeId: string) => void;
    overlayInsets?: MapInsets;
    fitTick?: number;
    mobileMap?: boolean;
    currentPlayerId?: string;
    events?: GameEvent[];
    onAnimationPlayerChange?: (playerId: string) => void;
    onOpenDeed?: (nodeId: string) => void;
  }

  let {
    players,
    deeds,
    data = board,
    landingChoices = [],
    canPickLanding = false,
    onPickLanding,
    overlayInsets = { left: 0, right: 0, top: 0, bottom: 0 },
    fitTick = 0,
    mobileMap = false,
    currentPlayerId = "",
    events = [],
    onAnimationPlayerChange,
    onOpenDeed,
  }: Props = $props();

  const positions = layoutById();
  const giants = gasGiantMarkers(positions);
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
  let suppressClick = $state(false);
  let dragging = $state(false);
  let dragStartX = 0;
  let dragStartY = 0;
  let dragViewport: Viewport | null = null;
  let deferCaptureToDrag = false;
  let pinchStartDistance = 0;
  let pinchStartViewport: Viewport | null = null;
  let hoveredNodeId = $state<string | null>(null);

  let shipPoses = $state<Record<string, ShipPose>>({});
  let knownNodes: Record<string, string> = {};
  let animating = false;
  let motionPaused = $state(false);
  let playbackDeeds = $state<Record<string, DeedRow> | null>(null);
  let animatingPlayerId = $state("");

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
  }

  const drawnShips = $derived.by(() => {
    const byNode = new Map<string, DrawnShip[]>();
    for (const player of players) {
      if (player.eliminated || !player.node_id) continue;
      const pose = shipPoses[player.id] ?? { nodeId: player.node_id, hopping: false };
      const list = byNode.get(pose.nodeId) ?? [];
      list.push({ id: player.id, name: player.name, pose, index: 0, total: 0 });
      byNode.set(pose.nodeId, list);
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

  function snapToPlayers() {
    const poses: Record<string, ShipPose> = {};
    const known: Record<string, string> = {};
    for (const player of players) {
      if (player.eliminated || !player.node_id) continue;
      poses[player.id] = { nodeId: player.node_id, hopping: false };
      known[player.id] = player.node_id;
    }
    shipPoses = poses;
    knownNodes = known;
  }

  function flownPath(playerId: string, from: string, to: string): string[] | null {
    const index = moveEventIndex(events, { playerId, from, to });
    return index >= 0 ? (events[index].path ?? null) : null;
  }

  async function animateChange(playerId: string, from: string, to: string) {
    const path = hopPath(from, to, flownPath(playerId, from, to));
    const hopMs = hopDurationMs(path.length - 1);
    shipPoses = { ...shipPoses, [playerId]: { nodeId: from, hopping: true } };
    for (let i = 1; i < path.length; i++) {
      await sleepWhileVisible(hopMs, () => motionPaused);
      shipPoses = { ...shipPoses, [playerId]: { nodeId: path[i], hopping: true } };
    }
    shipPoses = { ...shipPoses, [playerId]: { nodeId: to, hopping: false } };
    if (path.length > 1) playSoundEffect("ship-move", { volumeScale: 0.72 });
    knownNodes[playerId] = to;
  }

  $effect(() => {
    // Track the snapshot, not the animation's own pose writes. Reserving the
    // origin synchronously keeps the destination out of the first frame.
    const list = players;
    untrack(() => {
      const { poses, moves } = reserveShipOrigins(
        shipPoses,
        list,
        knownNodes,
        animating,
      );
      shipPoses = poses;
      if (moves.length === 0 || animating) {
        if (moves.length > 0) snapToPlayers();
        return;
      }

      const orderedMoves = sortMovesByEventOrder(moves, events);
      void (async () => {
        animating = true;
        try {
          for (const change of orderedMoves) {
            animatingPlayerId = change.playerId;
            onAnimationPlayerChange?.(change.playerId);
            playbackDeeds = deedStateBeforeArrival(deeds, events, change);
            await animateChange(change.playerId, change.from, change.to);
          }
        } finally {
          animating = false;
          animatingPlayerId = "";
          onAnimationPlayerChange?.("");
          playbackDeeds = null;
        }
        const { poses: settled, moves: follow } = reserveShipOrigins(
          shipPoses,
          list,
          knownNodes,
          false,
        );
        shipPoses = settled;
        if (follow.length > 0) snapToPlayers();
      })();
    });
  });

  type NodeClickAction = "landing" | "deed";

  function nodeClickAction(node: BoardNode): NodeClickAction | null {
    if (canPickLanding && choiceSet.has(node.id)) return "landing";
    if (node.deed && onOpenDeed) return "deed";
    return null;
  }

  function nodeFromTarget(target: EventTarget | null): BoardNode | null {
    const element = target as Element | null;
    const nodeId = element?.closest(".node")?.getAttribute("data-node-id");
    return nodeId ? (boardNodesById.get(nodeId) ?? null) : null;
  }

  function handleNodeActivate(node: BoardNode) {
    if (suppressClick) return;
    const action = nodeClickAction(node);
    if (action === "landing") {
      onPickLanding?.(node.id);
      return;
    }
    if (action === "deed") onOpenDeed?.(node.id);
  }

  export function nodeClientPoint(nodeId: string): { x: number; y: number } | null {
    const pos = positions.get(nodeId);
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

  function shipRingOffset(index: number, total: number, deed: boolean): { dx: number; dy: number } {
    if (total <= 1) return { dx: deed ? 26 : 22, dy: 0 };
    const distance = (deed ? 26 : 22) + Math.floor(index / 2) * 14;
    return { dx: index % 2 === 0 ? -distance : distance, dy: 0 };
  }

  function rect(): DOMRect {
    return svgEl?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
  }

  function localPointer(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const box = rect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    const { x, y } = localPointer(event);
    const box = rect();
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    viewport = zoomViewportAt(viewport, factor, x, y, box.width, box.height);
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    dragging = true;
    suppressClick = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragViewport = { ...viewport };
    // Capturing on pointerdown retargets the browser's click to the SVG,
    // bypassing interactive markers. Preserve their clicks until they become drags.
    const targetNode = nodeFromTarget(event.target);
    deferCaptureToDrag = targetNode ? nodeClickAction(targetNode) !== null : false;
    if (!deferCaptureToDrag) {
      (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging || !dragViewport) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (exceededDragThreshold(dx, dy)) {
      suppressClick = true;
      if (deferCaptureToDrag) {
        deferCaptureToDrag = false;
        (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
      }
    }
    const box = rect();
    viewport = panViewport(dragViewport, dx, dy, box.width, box.height);
  }

  function onPointerUp(event: PointerEvent) {
    dragging = false;
    deferCaptureToDrag = false;
    dragViewport = null;
    (event.currentTarget as Element).releasePointerCapture?.(event.pointerId);
    if (suppressClick) {
      queueMicrotask(() => {
        suppressClick = false;
      });
    }
  }

  function touchDistance(touches: TouchList): number {
    if (touches.length < 2) return 0;
    const a = touches[0];
    const b = touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function onTouchStart(event: TouchEvent) {
    if (event.touches.length === 2) {
      pinchStartDistance = touchDistance(event.touches);
      pinchStartViewport = { ...viewport };
    }
  }

  function onTouchMove(event: TouchEvent) {
    if (event.touches.length !== 2 || !pinchStartViewport || pinchStartDistance <= 0) return;
    event.preventDefault();
    const distance = touchDistance(event.touches);
    const factor = distance / pinchStartDistance;
    const cx = (event.touches[0].clientX + event.touches[1].clientX) / 2;
    const cy = (event.touches[0].clientY + event.touches[1].clientY) / 2;
    const box = rect();
    viewport = zoomViewportAt(
      pinchStartViewport,
      factor,
      cx - box.left,
      cy - box.top,
      box.width,
      box.height,
    );
    suppressClick = true;
  }

  function onTouchEnd() {
    pinchStartDistance = 0;
    pinchStartViewport = null;
    queueMicrotask(() => {
      suppressClick = false;
    });
  }

  function zoomBy(factor: number) {
    const box = rect();
    viewport = zoomViewportAt(viewport, factor, box.width / 2, box.height / 2, box.width, box.height);
    syncMapWidth();
  }

  function syncMapWidth() {
    mapWidthPx = rect().width;
  }

  function shipFocusNodeId(): string | null {
    const id = presentedCurrentPlayerId;
    if (!id) return null;
    const player = players.find((p) => p.id === id);
    if (!player || player.eliminated || !player.node_id) return null;
    return player.node_id;
  }

  function fitToVisibleArea() {
    const box = rect();
    const mapSize = { width: box.width, height: box.height };
    if (mobileMap) {
      const focusId = shipFocusNodeId();
      const focus = focusId ? positions.get(focusId) : null;
      if (focus) {
        viewport = viewportFocusOnPoint(focus, mapSize, overlayInsets);
        syncMapWidth();
        return;
      }
    }
    viewport = viewportFitInArea(baseViewport, mapSize, overlayInsets);
    syncMapWidth();
  }

  export function zoomIn() {
    zoomBy(1.2);
  }

  export function zoomOut() {
    zoomBy(1 / 1.2);
  }

  export function resetView() {
    fitToVisibleArea();
  }

  onMount(() => {
    snapToPlayers();
    const onVis = () => {
      motionPaused = document.hidden;
    };
    document.addEventListener("visibilitychange", onVis);
    onVis();
    return () => document.removeEventListener("visibilitychange", onVis);
  });

  onDestroy(() => {
    animating = false;
    if (animatingPlayerId) onAnimationPlayerChange?.("");
  });

  $effect(() => {
    fitTick;
    presentedCurrentPlayerId;
    mobileMap;
    if (!svgEl) return;
    queueMicrotask(() => fitToVisibleArea());
  });

  function nodeRadius(node: BoardNode): number {
    return bodyDiskRadius(node);
  }
</script>

<section class="board-wrap" aria-label="Solar system board">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <svg
    bind:this={svgEl}
    class="board"
    class:motion-paused={motionPaused}
    viewBox={viewBox}
    role="img"
    aria-labelledby="board-title"
    onwheel={onWheel}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    ontouchstart={onTouchStart}
    ontouchmove={onTouchMove}
    ontouchend={onTouchEnd}
  >
    <title id="board-title">Barons of Sol flight map</title>
    <defs>
      <filter id="glow-legal" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#74c0fc" flood-opacity="0.9" />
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
        class="body-name"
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
    <g class="giants" pointer-events="none">
      {#each giants as giant (giant.id)}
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
          class="body-name"
          class:visible={showGiantNames}
          x={giant.cx}
          y={giant.cy}
          text-anchor="middle"
          dominant-baseline="central"
        >{giant.name}</text>
      {/each}
    </g>
    {#each data.nodes as node (node.id)}
      {@const pos = positions.get(node.id)}
      {#if pos}
        {@const landable = choiceSet.has(node.id)}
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
          <title>{NODE_NAMES[node.id] ?? node.id}</title>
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
              stroke={landable ? "#74c0fc" : "#1a1f36"}
              stroke-width={landable ? 3 : 1.2}
              opacity="1"
              filter={landable ? "url(#glow-legal)" : undefined}
              class:pointer={clickAction === "landing"}
              class:deed-pointer={clickAction === "deed"}
            />
            {#if orreryLayoutMeta}
              <circle r={r} fill="url(#planet-shade)" pointer-events="none" />
              <circle
                r={r}
                fill="none"
                stroke={landable ? "#74c0fc" : "#1a1f36"}
                stroke-width={landable ? 3 : 1.2}
                pointer-events="none"
              />
            {/if}
          {:else}
            {@const icon = locationIconPath(node.kind, node)}
            <g
              class:pointer={clickAction === "landing"}
              class:deed-inspect={clickAction === "deed"}
              transform={`scale(${locationIconScale(node.kind)})`}
            >
              {#if icon}
                <path
                  d={icon}
                  fill={locationIconFill(node.kind)}
                  fill-rule="nonzero"
                  stroke="#05070f"
                  stroke-width={node.kind === "space" || node.kind === "well_orbit" || node.kind === "well_pull" ? 0.35 : 0.8}
                  stroke-linejoin="round"
                  stroke-linecap="round"
                  paint-order="stroke fill"
                  filter={landable ? "url(#glow-legal)" : undefined}
                />
              {/if}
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
              d="M-6.4,-6.8 V-14.6 H-2.5 V-17.2 H-4.7 V-20.4 H4.7 V-17.2 H2.5 V-14.6 H6.4 V-6.8 A6.4,4.2 0 0 1 -6.4,-6.8 Z"
              pointer-events="none"
            />
          {/if}
        {/snippet}
        {#if clickAction}
          <g
            class="node clickable"
            class:landable
            data-node-id={node.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            role="button"
            tabindex="0"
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
            data-node-id={node.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            role="group"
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
        {#if pos}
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
  </svg>
  {#if canPickLanding && landingChoices.length > 0}
    <p class="hint">Highlighted spaces are legal landings — click one to land.</p>
  {/if}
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
  .node.clickable .pointer,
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
  .depot {
    fill: #f4f7ff;
    stroke: #05070f;
    stroke-width: 0.9;
    stroke-linejoin: round;
    paint-order: stroke fill;
  }
  .body-name {
    font-family: var(--bos-font-display);
    font-size: 20px;
    fill: #f8f9fa;
    stroke: #06101c;
    stroke-width: 3px;
    paint-order: stroke fill;
    letter-spacing: 0.08em;
    user-select: none;
    opacity: 0;
    transition: opacity 0.15s ease;
  }
  .body-name.visible {
    opacity: 1;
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
  .hint {
    position: absolute;
    left: 0.5rem;
    right: 0.5rem;
    bottom: 0.35rem;
    margin: 0;
    padding: 0.35rem 0.5rem;
    font-size: 0.75rem;
    color: #e8ecf4;
    background: rgba(12, 18, 32, 0.78);
    border-radius: 0.35rem;
    pointer-events: none;
    text-align: center;
  }
  .board.motion-paused :global(*) {
    animation-play-state: paused !important;
    transition: none !important;
  }
</style>