<script lang="ts">
  import { onMount } from "svelte";
  import layoutDocJson from "../frontend/src/board/board_layout.json";
  import { board, type BoardNode } from "../frontend/src/board/board";
  import {
    buildBoardEdges,
    findLayoutEdgeCrossings,
    findLayoutNodesTooClose,
    groupColor,
    LAYOUT_MIN_NODE_DISTANCE,
    nodeDisplayLabel,
    parseLayoutDocument,
    playerShipColor,
    type LayoutNode,
    type OrreryRing,
  } from "../frontend/src/board/boardLayout";
  import {
    exceededDragThreshold,
    panViewport,
    viewBoxString,
    zoomViewportAt,
    type Viewport,
  } from "../frontend/src/board/boardViewport";
  import { NODE_NAMES } from "../frontend/src/board/nodeNames";
  import {
    bodyDiskRadius,
    FUEL_DEPOT_PATH,
    locationIconFill,
    locationIconPath,
    locationIconScale,
    markerTop,
    ownerRingRadius,
    usesDeedMarker,
  } from "../frontend/src/board/nodeMarkers";
  import RocketShip from "../frontend/src/board/RocketShip.svelte";
  import { shipRingOffset } from "../frontend/src/board/shipPlacement";
  import { GAS_GIANT_ORBITS, gasGiantMarkers, SOL_MARKER } from "../frontend/src/board/gasGiants";

  type Point = { x: number; y: number };
  type Positions = Record<string, Point>;

  const initialDoc = parseLayoutDocument(JSON.parse(JSON.stringify(layoutDocJson)));
  const initialMeta = (layoutDocJson as { meta?: Record<string, unknown> }).meta ?? {};
  const initialPositions = positionsFromDocument(initialDoc.nodes);
  const edges = buildBoardEdges(board.nodes);
  const directionEdges = board.nodes.flatMap((node) =>
    node.next.map((to) => ({ from: node.id, to })),
  );
  const orbitSquash = initialDoc.meta?.orbit_squash ?? 0.5;
  const planetOrbits = Object.entries(initialDoc.meta?.orbit_rx ?? {});
  const planetOrbitById = new Map(
    planetOrbits
      .filter(([name]) => board.nodes.some((node) => node.id === name))
      .map(([name, rx]) => [name, { rx: Number(rx), ry: Number(rx) * orbitSquash }]),
  );
  const initialClusters = initialDoc.clusters ?? {};

  const PREVIEW_PLAYERS = [
    { id: "ada", name: "Ada" },
    { id: "bea", name: "Bea" },
    { id: "cy", name: "Cy" },
    { id: "dee", name: "Dee" },
  ];

  const initialViewport = fitViewportFor(initialPositions, 48);

  let positions = $state<Positions>(copyPositions(initialPositions));
  let viewport = $state<Viewport>({ ...initialViewport });
  let svgEl: SVGSVGElement | undefined = $state();
  let selectedNodeId = $state(board.nodes[0]?.id ?? "");
  let hoveredNodeId = $state<string | null>(null);
  let nodeFilter = $state("");
  let showAllLabels = $state(true);
  let showClusterGuides = $state(true);
  let showDirectionArrows = $state(true);
  let snapStep = $state(1);
  let snapPlanetsToOrbits = $state(true);
  let showRocketPreview = $state(true);
  let showOwnerPreview = $state(true);
  let showDepotPreview = $state(true);
  let saveState = $state("");
  let saveError = $state("");
  let saving = $state(false);
  let savedPositions = copyPositions(initialPositions);
  let savedFingerprint = $state(positionsFingerprint(initialPositions));

  let draggingNodeId: string | null = null;
  let dragOffset: Point = { x: 0, y: 0 };
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panStartViewport: Viewport | null = null;

  const filteredNodes = $derived.by(() => {
    const query = nodeFilter.trim().toLowerCase();
    if (!query) return board.nodes;
    return board.nodes.filter((node) => {
      const name = NODE_NAMES[node.id] ?? node.id;
      return node.id.toLowerCase().includes(query) || name.toLowerCase().includes(query);
    });
  });

  const coordsMap = $derived.by(() => {
    return new Map<string, LayoutNode>(
      Object.entries(positions).map(([id, point]) => [id, { id, x: point.x, y: point.y }]),
    );
  });

  const clusters = $derived.by(() => computeClusters(positions));
  const giants = $derived.by(() => gasGiantMarkers(coordsMap, clusters));
  const crossings = $derived.by(() => findLayoutEdgeCrossings(coordsMap, edges));
  const tooClose = $derived.by(() => findLayoutNodesTooClose(LAYOUT_MIN_NODE_DISTANCE, coordsMap));
  const edgeLengthStats = $derived.by(() => {
    let min = Infinity;
    let max = 0;
    let total = 0;
    let count = 0;
    for (const edge of edges) {
      const a = positions[edge.from];
      const b = positions[edge.to];
      if (!a || !b) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      min = Math.min(min, length);
      max = Math.max(max, length);
      total += length;
      count += 1;
    }
    return count ? { min, mean: total / count, max } : null;
  });
  const mapBounds = $derived.by(() => {
    const points = Object.values(positions);
    if (points.length === 0) return null;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    return { width, height, aspect: width / height };
  });
  const routeClearance = $derived.by(() => {
    let best: { edge: { from: string; to: string }; nodeId: string; distance: number } | null = null;
    for (const edge of edges) {
      const a = positions[edge.from];
      const b = positions[edge.to];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;
      for (const node of board.nodes) {
        if (node.id === edge.from || node.id === edge.to) continue;
        const point = positions[node.id];
        if (!point) continue;
        const t = Math.max(
          0,
          Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared),
        );
        const distance = Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
        if (!best || distance < best.distance) {
          best = { edge, nodeId: node.id, distance };
        }
      }
    }
    return best;
  });
  const selectedNode = $derived(board.nodes.find((node) => node.id === selectedNodeId) ?? null);
  const selectedPos = $derived(selectedNodeId ? positions[selectedNodeId] : undefined);
  const dirty = $derived(positionsFingerprint(positions) !== savedFingerprint);

  function positionsFromDocument(nodes: LayoutNode[]): Positions {
    return Object.fromEntries(nodes.map((node) => [node.id, { x: node.x, y: node.y }]));
  }

  function copyPositions(source: Positions): Positions {
    return Object.fromEntries(
      Object.entries(source).map(([id, point]) => [id, { x: point.x, y: point.y }]),
    );
  }

  function positionsFingerprint(source: Positions): string {
    return board.nodes
      .map((node) => {
        const point = source[node.id];
        return `${node.id}:${point?.x ?? 0},${point?.y ?? 0}`;
      })
      .join("|");
  }

  function computeClusters(pos: Positions): Record<string, OrreryRing> {
    const out: Record<string, OrreryRing> = {};
    for (const giant of GAS_GIANT_ORBITS) {
      const points = giant.nodes.map((id) => pos[id]).filter(Boolean);
      if (points.length === 0) continue;
      const baseline = initialClusters[giant.id];
      const unchanged = giant.nodes.every((id) => {
        const before = initialPositions[id];
        const now = pos[id];
        return before && now && before.x === now.x && before.y === now.y;
      });
      if (baseline && unchanged) {
        out[giant.id] = { ...baseline };
        continue;
      }
      const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
      const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
      let rx: number;
      let ry: number;
      if (baseline) {
        const scale = Math.max(
          ...points.map((point) => Math.hypot((point.x - cx) / baseline.rx, (point.y - cy) / baseline.ry)),
        );
        rx = baseline.rx * scale;
        ry = baseline.ry * scale;
      } else {
        rx = Math.max(1, ...points.map((point) => Math.abs(point.x - cx)));
        ry = Math.max(1, ...points.map((point) => Math.abs(point.y - cy)));
      }
      out[giant.id] = { cx, cy, rx, ry };
    }
    return out;
  }

  function fitViewportFor(pos: Positions, padding = 48, size?: { width: number; height: number }): Viewport {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of Object.values(pos)) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    const base = {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2,
    };
    if (!size || size.width <= 0 || size.height <= 0) return base;
    const scale = Math.max(base.width / size.width, base.height / size.height);
    const width = scale * size.width;
    const height = scale * size.height;
    const cx = base.x + base.width / 2;
    const cy = base.y + base.height / 2;
    return { x: cx - width / 2, y: cy - height / 2, width, height };
  }

  function aspectMatchedViewport(current: Viewport, size: { width: number; height: number }): Viewport {
    if (size.width <= 0 || size.height <= 0) return current;
    const height = current.width * (size.height / size.width);
    const cx = current.x + current.width / 2;
    const cy = current.y + current.height / 2;
    return { x: cx - current.width / 2, y: cy - height / 2, width: current.width, height };
  }

  function rect(): DOMRect {
    return svgEl?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
  }

  function boardPoint(event: PointerEvent | WheelEvent): Point {
    const box = rect();
    return {
      x: viewport.x + ((event.clientX - box.left) / Math.max(1, box.width)) * viewport.width,
      y: viewport.y + ((event.clientY - box.top) / Math.max(1, box.height)) * viewport.height,
    };
  }

  function snap(value: number): number {
    return snapStep > 0 ? Math.round(value / snapStep) * snapStep : value;
  }

  function projectToOrbit(nodeId: string, point: Point): Point {
    const orbit = planetOrbitById.get(nodeId);
    if (!orbit) return point;
    const norm = Math.hypot(point.x / orbit.rx, point.y / orbit.ry);
    if (norm === 0) return point;
    return { x: round1(point.x / norm), y: round1(point.y / norm) };
  }

  function applySnap(nodeId: string, point: Point): Point {
    return snapPlanetsToOrbits ? projectToOrbit(nodeId, point) : point;
  }

  function snapAllPlanetsToOrbits() {
    for (const nodeId of planetOrbitById.keys()) {
      const pos = positions[nodeId];
      if (!pos) continue;
      const snapped = projectToOrbit(nodeId, pos);
      pos.x = snapped.x;
      pos.y = snapped.y;
    }
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    const box = rect();
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    viewport = zoomViewportAt(
      viewport,
      factor,
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height,
    );
  }

  function capturePointer(target: Element, pointerId: number) {
    try {
      target.setPointerCapture?.(pointerId);
    } catch {}
  }

  function onNodePointerDown(event: PointerEvent, node: BoardNode) {
    if (event.button !== 0) return;
    event.stopPropagation();
    selectedNodeId = node.id;
    const point = boardPoint(event);
    const pos = positions[node.id];
    draggingNodeId = node.id;
    dragOffset = { x: pos.x - point.x, y: pos.y - point.y };
    capturePointer(event.currentTarget as Element, event.pointerId);
  }

  function onSvgPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    panning = true;
    panStartX = event.clientX;
    panStartY = event.clientY;
    panStartViewport = { ...viewport };
    capturePointer(event.currentTarget as Element, event.pointerId);
  }

  function onSvgPointerMove(event: PointerEvent) {
    if (draggingNodeId) {
      const point = boardPoint(event);
      const next = applySnap(draggingNodeId, {
        x: snap(point.x + dragOffset.x),
        y: snap(point.y + dragOffset.y),
      });
      positions[draggingNodeId].x = next.x;
      positions[draggingNodeId].y = next.y;
      return;
    }
    if (!panning || !panStartViewport) return;
    const dx = event.clientX - panStartX;
    const dy = event.clientY - panStartY;
    if (!exceededDragThreshold(dx, dy)) return;
    const box = rect();
    viewport = panViewport(panStartViewport, dx, dy, box.width, box.height);
  }

  function onSvgPointerUp(event: PointerEvent) {
    draggingNodeId = null;
    panning = false;
    panStartViewport = null;
    const element = event.currentTarget as Element;
    if (element.hasPointerCapture?.(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }

  function resetView() {
    viewport = fitViewportFor(positions, 48, rect());
  }

  onMount(() => {
    if (snapPlanetsToOrbits) snapAllPlanetsToOrbits();
    resetView();
    const observer = new ResizeObserver(() => {
      viewport = aspectMatchedViewport(viewport, rect());
    });
    if (svgEl) observer.observe(svgEl);
    return () => observer.disconnect();
  });

  function resetLayout() {
    if (dirty && !window.confirm("Discard all unsaved position changes?")) return;
    positions = copyPositions(savedPositions);
    resetView();
    saveState = "";
    saveError = "";
  }

  function round1(value: number): number {
    return Math.round(value * 10) / 10;
  }

  function layoutPayload() {
    const clusterIds = [
      ...Object.keys(initialClusters),
      ...Object.keys(clusters).filter((id) => !(id in initialClusters)),
    ];
    const clusterPayload = Object.fromEntries(
      clusterIds.filter((id) => clusters[id]).map((id) => [
        id,
        {
          cx: round1(clusters[id].cx),
          cy: round1(clusters[id].cy),
          rx: round1(clusters[id].rx),
          ry: round1(clusters[id].ry),
        },
      ]),
    );
    return {
      source: "Hand-edited solar-system layout (Sun at 0,0; +x right, +y down). Positions only; graph topology unchanged.",
      meta: {
        ...initialMeta,
        crossings: crossings.length,
      },
      clusters: clusterPayload,
      nodes: board.nodes.map((node) => ({
        id: node.id,
        x: round1(positions[node.id].x),
        y: round1(positions[node.id].y),
      })),
    };
  }

  async function saveLayout() {
    saving = true;
    saveState = "";
    saveError = "";
    try {
      const response = await fetch("/api/layout-editor/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(layoutPayload()),
      });
      if (!response.ok) {
        throw new Error((await response.text()) || `save failed with HTTP ${response.status}`);
      }
      savedPositions = copyPositions(positions);
      savedFingerprint = positionsFingerprint(positions);
      saveState = "Saved to frontend/src/board/board_layout.json";
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error);
    } finally {
      saving = false;
    }
  }

  function downloadLayout() {
    const blob = new Blob([`${JSON.stringify(layoutPayload(), null, 1)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "board_layout.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function setSelectedCoordinate(axis: "x" | "y", raw: string) {
    if (!selectedNodeId) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const next = applySnap(selectedNodeId, {
      x: positions[selectedNodeId].x,
      y: positions[selectedNodeId].y,
      [axis]: value,
    });
    positions[selectedNodeId].x = next.x;
    positions[selectedNodeId].y = next.y;
  }

  function nudgeSelected(dx: number, dy: number) {
    if (!selectedNodeId) return;
    const next = applySnap(selectedNodeId, {
      x: snap(positions[selectedNodeId].x + dx),
      y: snap(positions[selectedNodeId].y + dy),
    });
    positions[selectedNodeId].x = next.x;
    positions[selectedNodeId].y = next.y;
  }

  function nodeRadius(node: BoardNode): number {
    return bodyDiskRadius(node);
  }
</script>

<main class="editor-shell">
  <aside class="editor-panel">
    <header>
      <h1>Layout editor</h1>
      <p>Drag any node to reposition it. Drag empty space to pan; use the mouse wheel to zoom.</p>
    </header>

    <section class="controls actions" aria-label="Layout actions">
      <button class="bos-btn bos-btn-primary" type="button" onclick={saveLayout} disabled={saving || !dirty}>
        {saving ? "Saving…" : "Save layout"}
      </button>
      <button class="bos-btn" type="button" onclick={resetLayout} disabled={!dirty}>Reset</button>
      <button class="bos-btn" type="button" onclick={downloadLayout}>Download JSON</button>
      {#if saveState}<p class="status ok">{saveState}</p>{/if}
      {#if saveError}<p class="status error">{saveError}</p>{/if}
    </section>

    <section class="controls" aria-label="Node selection">
      <h2>Node</h2>
      <input
        class="text-input"
        type="search"
        placeholder="Filter nodes…"
        bind:value={nodeFilter}
        aria-label="Filter nodes"
      />
      <select class="node-list" bind:value={selectedNodeId} size="9" aria-label="Map nodes">
        {#each filteredNodes as node (node.id)}
          <option value={node.id}>{NODE_NAMES[node.id] ?? node.id}</option>
        {/each}
      </select>
      {#if selectedNode && selectedPos}
        <div class="selected-summary">
          <strong>{NODE_NAMES[selectedNode.id] ?? selectedNode.id}</strong>
          <span>{selectedNode.id}</span>
        </div>
        <div class="coord-grid">
          <label>
            X
            <input
              type="number"
              step="0.1"
              value={round1(selectedPos.x)}
              oninput={(event) => setSelectedCoordinate("x", event.currentTarget.value)}
            />
          </label>
          <label>
            Y
            <input
              type="number"
              step="0.1"
              value={round1(selectedPos.y)}
              oninput={(event) => setSelectedCoordinate("y", event.currentTarget.value)}
            />
          </label>
        </div>
        <div class="nudge-pad" aria-label="Nudge selected node">
          <span></span>
          <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge up" onclick={() => nudgeSelected(0, -snapStep || -1)}>↑</button>
          <span></span>
          <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge left" onclick={() => nudgeSelected(-snapStep || -1, 0)}>←</button>
          <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge down" onclick={() => nudgeSelected(0, snapStep || 1)}>↓</button>
          <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge right" onclick={() => nudgeSelected(snapStep || 1, 0)}>→</button>
        </div>
      {/if}
    </section>

    <section class="controls" aria-label="Decoration previews">
      <h2>Preview on selected node</h2>
      <label class="check-row">
        <input type="checkbox" bind:checked={showRocketPreview} />
        Rockets
      </label>
      <label class="check-row">
        <input type="checkbox" bind:checked={showOwnerPreview} />
        Ownership ring
      </label>
      <label class="check-row">
        <input type="checkbox" bind:checked={showDepotPreview} />
        Fuel depot
      </label>
    </section>

    <section class="controls" aria-label="View options">
      <h2>View</h2>
      <label class="check-row">
        <input type="checkbox" bind:checked={showAllLabels} />
        Show all labels
      </label>
      <label class="check-row">
        <input type="checkbox" bind:checked={showClusterGuides} />
        Show moon-ring guides
      </label>
      <label class="check-row">
        <input type="checkbox" bind:checked={showDirectionArrows} />
        Show direction arrows
      </label>
      <button class="bos-btn" type="button" onclick={resetView}>Fit map</button>
    </section>

    <section class="controls" aria-label="Snapping">
      <h2>Snapping</h2>
      <label class="select-row">
        Grid snap
        <select bind:value={snapStep}>
          <option value={0}>Off</option>
          <option value={0.1}>0.1</option>
          <option value={0.5}>0.5</option>
          <option value={1}>1</option>
          <option value={5}>5</option>
          <option value={10}>10</option>
        </select>
      </label>
      <label class="check-row">
        <input
          type="checkbox"
          bind:checked={snapPlanetsToOrbits}
          onchange={() => {
            if (snapPlanetsToOrbits) snapAllPlanetsToOrbits();
          }}
        />
        Snap planets to orbits
      </label>
    </section>

    <section class="controls validation" aria-label="Layout validation">
      <h2>Validation</h2>
      <dl>
        <div><dt>Route crossings</dt><dd class:bad={crossings.length > 0}>{crossings.length}</dd></div>
        <div><dt>Close pairs</dt><dd class:bad={tooClose.length > 0}>{tooClose.length}</dd></div>
        <div><dt>Minimum gap</dt><dd>{LAYOUT_MIN_NODE_DISTANCE}</dd></div>
        {#if routeClearance}
          <div><dt>Route clearance</dt><dd>{routeClearance.distance.toFixed(1)}</dd></div>
        {/if}
        {#if edgeLengthStats}
          <div>
            <dt>Edge min/mean/max</dt>
            <dd>{edgeLengthStats.min.toFixed(1)} / {edgeLengthStats.mean.toFixed(1)} / {edgeLengthStats.max.toFixed(1)}</dd>
          </div>
        {/if}
        {#if mapBounds}
          <div><dt>Map bounds</dt><dd>{Math.round(mapBounds.width)} × {Math.round(mapBounds.height)}</dd></div>
          <div><dt>Map aspect</dt><dd>{mapBounds.aspect.toFixed(2)}</dd></div>
        {/if}
      </dl>
      {#if crossings.length > 0}
        <p class="warning">Crossing: {crossings[0].a.from}–{crossings[0].a.to} / {crossings[0].b.from}–{crossings[0].b.to}</p>
      {/if}
      {#if tooClose.length > 0}
        <p class="warning">Closest pair: {tooClose[0].a} / {tooClose[0].b} ({tooClose[0].distance.toFixed(1)})</p>
      {/if}
      {#if routeClearance}
        <p class="metric-note">
          Closest route pass: {routeClearance.edge.from}–{routeClearance.edge.to} near {routeClearance.nodeId}
        </p>
      {/if}
    </section>
  </aside>

  <section class="map-stage" aria-label="Solar system layout editor">
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <svg
      bind:this={svgEl}
      class="board"
      viewBox={viewBoxString(viewport)}
      role="application"
      aria-label="Drag map nodes to edit the layout"
      onwheel={onWheel}
      onpointerdown={onSvgPointerDown}
      onpointermove={onSvgPointerMove}
      onpointerup={onSvgPointerUp}
      onpointercancel={onSvgPointerUp}
    >
      <defs>
        <filter id="editor-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#74c0fc" flood-opacity="0.9" />
        </filter>
        <filter id="editor-sun-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <radialGradient id="editor-sungrad">
          <stop offset="0" stop-color="#fff3b0" />
          <stop offset="0.6" stop-color="#ffd43b" />
          <stop offset="1" stop-color="#ff9f1c" />
        </radialGradient>
        <radialGradient id="editor-planet-shade" cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stop-color="#fff" stop-opacity="0.28" />
          <stop offset="0.55" stop-color="#fff" stop-opacity="0" />
          <stop offset="1" stop-color="#000" stop-opacity="0.35" />
        </radialGradient>
      </defs>

      <rect class="sky" x="-9999" y="-9999" width="19998" height="19998" />
      <g pointer-events="none">
        {#each planetOrbits as [name, rx] (name)}
          <ellipse class="orbit" cx="0" cy="0" {rx} ry={rx * orbitSquash} />
        {/each}
      </g>
      <g pointer-events="none">
        <circle
          cx={SOL_MARKER.cx}
          cy={SOL_MARKER.cy}
          r={SOL_MARKER.r * 1.5}
          fill="#ffb020"
          opacity="0.5"
          filter="url(#editor-sun-glow)"
        />
        <circle cx={SOL_MARKER.cx} cy={SOL_MARKER.cy} r={SOL_MARKER.r} fill="url(#editor-sungrad)" />
      </g>

      {#if showClusterGuides}
        <g pointer-events="none">
          {#each Object.entries(clusters) as [id, ring] (id)}
            <ellipse class="cluster-guide" cx={ring.cx} cy={ring.cy} rx={ring.rx} ry={ring.ry} />
          {/each}
        </g>
      {/if}

      <g class="edges" pointer-events="none">
        {#each edges as edge (`${edge.from}-${edge.to}`)}
          {@const a = positions[edge.from]}
          {@const b = positions[edge.to]}
          {#if a && b}
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              class={edge.from === selectedNodeId || edge.to === selectedNodeId ? "edge selected-edge" : "edge"}
            />
          {/if}
        {/each}
      </g>

      {#if showDirectionArrows}
        <g class="direction-arrows" pointer-events="none">
          {#each directionEdges as edge (`${edge.from}-${edge.to}`)}
            {@const a = positions[edge.from]}
            {@const b = positions[edge.to]}
            {#if a && b}
              {@const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI}
              <path
                class="direction-arrow"
                transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${angle})`}
                d="M 5 0 L -4 -4 L -1.8 0 L -4 4 Z"
              />
            {/if}
          {/each}
        </g>
      {/if}

      <g class="giants" pointer-events="none">
        {#each giants as giant (giant.id)}
          {#if giant.id === "Saturn"}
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
          <circle cx={giant.cx} cy={giant.cy} r={giant.r} fill="url(#editor-planet-shade)" />
          {#if giant.id === "Saturn"}
            <path
              class="saturn-ring"
              d={`M ${giant.cx - giant.r * 2.2} ${giant.cy} A ${giant.r * 2.2} ${giant.r * 0.62} 0 0 0 ${giant.cx + giant.r * 2.2} ${giant.cy}`}
              transform={`rotate(-14 ${giant.cx} ${giant.cy})`}
            />
          {/if}
        {/each}
      </g>

      {#each board.nodes as node (node.id)}
        {@const pos = positions[node.id]}
        {@const deed = usesDeedMarker(node)}
        {@const disk = deed || node.start}
        {@const r = nodeRadius(node)}
        {@const selected = node.id === selectedNodeId}
        {@const hovered = node.id === hoveredNodeId}
        {#if pos}
          <g
            class="node"
            class:selected
            data-node-id={node.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            role="button"
            tabindex="0"
            onpointerdown={(event) => onNodePointerDown(event, node)}
            onpointerenter={() => (hoveredNodeId = node.id)}
            onpointerleave={() => {
              if (hoveredNodeId === node.id) hoveredNodeId = null;
            }}
            onkeydown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectedNodeId = node.id;
              }
            }}
          >
            <title>{NODE_NAMES[node.id] ?? node.id}</title>
            <circle class="hit-target" r="20" />
            {#if selected && showOwnerPreview}
              <circle
                r={ownerRingRadius(node)}
                fill="none"
                stroke={playerShipColor("ada")}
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
              />
              <circle r={r} fill="url(#editor-planet-shade)" pointer-events="none" />
              <circle
                r={r}
                fill="none"
                stroke="#1a1f36"
                stroke-width="1.2"
                pointer-events="none"
              />
            {:else}
              {@const icon = locationIconPath(node.kind, node)}
              <g transform={`scale(${locationIconScale(node.kind)})`} pointer-events="none">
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
                  />
                {/if}
              </g>
            {/if}
            {#if selected}
              <circle class="selection-mark" r="3.2" pointer-events="none" />
            {/if}
            {#if showAllLabels || selected || hovered}
              <text
                class="label visible"
                y={disk ? r + 12 : 14}
                text-anchor="middle"
                pointer-events="none"
              >
                {nodeDisplayLabel(node)}
              </text>
            {/if}
            {#if selected && showDepotPreview}
              <path
                class="depot"
                transform={`translate(0 ${markerTop(node)})`}
                d={FUEL_DEPOT_PATH}
                pointer-events="none"
              />
            {/if}
          </g>
        {/if}
      {/each}

      {#if showRocketPreview && selectedNode && selectedPos}
        <g class="ships" pointer-events="none">
          {#each PREVIEW_PLAYERS as player, index (player.id)}
            {@const off = shipRingOffset(index, PREVIEW_PLAYERS.length, Boolean(selectedNode.deed))}
            <RocketShip
              playerId={player.id}
              playerName={player.name}
              x={selectedPos.x + off.dx}
              y={selectedPos.y + off.dy}
              current={false}
              hopping={false}
              motionPaused={true}
            />
          {/each}
        </g>
      {/if}
    </svg>
  </section>
</main>

<style>
  .editor-shell {
    height: 100vh;
    width: 100vw;
    display: grid;
    grid-template-columns: 19rem minmax(0, 1fr);
    overflow: hidden;
    background: #060a14;
  }
  .editor-panel {
    overflow-y: auto;
    padding: 1rem;
    border-right: 1px solid var(--bos-border);
    background: rgba(8, 14, 28, 0.96);
    box-shadow: 8px 0 28px rgba(0, 0, 0, 0.32);
    z-index: 2;
  }
  h1 {
    margin: 0 0 0.35rem;
    font-family: var(--bos-font-display);
    font-size: 1.2rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  h2 {
    margin: 0 0 0.6rem;
    font-family: var(--bos-font-display);
    font-size: 0.82rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #cfe0ff;
  }
  p {
    color: var(--bos-text-muted);
    line-height: 1.35;
  }
  .controls {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid rgba(60, 242, 255, 0.18);
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .actions .bos-btn-primary,
  .actions .status {
    grid-column: 1 / -1;
  }
  .bos-btn,
  .text-input,
  select,
  input[type="number"] {
    font: inherit;
  }
  .bos-btn {
    min-height: 2.25rem;
  }
  .text-input,
  select,
  input[type="number"] {
    box-sizing: border-box;
    width: 100%;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    padding: 0.45rem 0.55rem;
  }
  .node-list {
    margin-top: 0.5rem;
    min-height: 11rem;
  }
  .selected-summary {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    margin-top: 0.65rem;
  }
  .selected-summary span {
    color: var(--bos-text-dim);
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }
  .coord-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    margin-top: 0.65rem;
  }
  .coord-grid label,
  .select-row {
    display: grid;
    gap: 0.3rem;
    color: var(--bos-text-muted);
    font-size: 0.82rem;
  }
  .nudge-pad {
    width: max-content;
    display: grid;
    grid-template-columns: repeat(3, 2.25rem);
    gap: 0.3rem;
    margin: 0.65rem auto 0;
  }
  .nudge-pad .bos-btn-icon {
    width: 2.25rem;
    height: 2.25rem;
    min-height: 2.25rem;
  }
  .check-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.55rem 0;
    color: var(--bos-text);
  }
  .select-row {
    margin: 0.55rem 0;
  }
  .status {
    margin: 0.4rem 0 0;
    font-size: 0.82rem;
  }
  .status.ok {
    color: #51cf66;
  }
  .status.error,
  .warning {
    color: #ff8787;
  }
  .validation dl {
    display: grid;
    gap: 0.35rem;
    margin: 0;
  }
  .validation dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  .validation dt {
    color: var(--bos-text-muted);
  }
  .validation dd {
    margin: 0;
    color: #51cf66;
    font-weight: 700;
  }
  .validation dd.bad {
    color: #ff8787;
  }
  .warning,
  .metric-note {
    margin: 0.6rem 0 0;
    font-size: 0.78rem;
  }
  .metric-note {
    color: var(--bos-text-muted);
  }
  .map-stage {
    min-width: 0;
    min-height: 0;
  }
  .board {
    width: 100%;
    height: 100%;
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
  .cluster-guide {
    fill: none;
    stroke: #ff8ef3;
    stroke-opacity: 0.55;
    stroke-width: 2.2;
    stroke-dasharray: 8 4;
    filter: drop-shadow(0 0 3px rgba(255, 142, 243, 0.45));
  }
  .edge {
    stroke: #5c8fd6;
    stroke-width: 1.65;
    stroke-opacity: 0.9;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.35));
  }
  .edge.selected-edge {
    stroke: #a5d8ff;
    stroke-width: 2.4;
    stroke-opacity: 1;
  }
  .direction-arrow {
    fill: #ffd43b;
    stroke: #060a14;
    stroke-width: 0.8;
    stroke-linejoin: round;
    paint-order: stroke fill;
    filter: drop-shadow(0 0 2px rgba(255, 212, 59, 0.7));
  }
  .saturn-ring {
    fill: none;
    stroke: #82703f;
    stroke-width: 4;
  }
  .node {
    cursor: move;
    outline: none;
  }
  .hit-target {
    fill: transparent;
  }
  .selection-mark {
    fill: #f8f9fa;
    stroke: #060a14;
    stroke-width: 0.9;
    filter: drop-shadow(0 0 2px rgba(255, 255, 255, 0.75));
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
    user-select: none;
    paint-order: stroke;
    stroke: #060a14;
    stroke-width: 2.5px;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.55));
  }
  @media (max-width: 800px) {
    .editor-shell {
      grid-template-columns: 15rem minmax(0, 1fr);
    }
    .editor-panel {
      padding: 0.7rem;
    }
  }
</style>
