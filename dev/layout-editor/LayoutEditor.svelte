<script lang="ts">
  import { onMount } from "svelte";
  import { board, type BoardNode } from "../../frontend/src/board/board";
  import {
    findLayoutEdgeCrossings,
    findLayoutNodesTooClose,
    LAYOUT_MIN_NODE_DISTANCE,
    type LayoutNode,
  } from "../../frontend/src/board/boardLayout";
  import {
    exceededDragThreshold,
    panViewport,
    viewBoxString,
    zoomViewportAt,
    type Viewport,
  } from "../../frontend/src/board/boardViewport";
  import { NODE_NAMES } from "../../frontend/src/board/nodeNames";
  import { gasGiantMarkers } from "../../frontend/src/board/gasGiants";
  import LayoutEditorCanvas from "./LayoutEditorCanvas.svelte";
  import LayoutEditorSidebar from "./LayoutEditorSidebar.svelte";
  import {
    aspectMatchedViewport,
    computeClusters,
    computeEdgeLengthStats,
    computeMapBounds,
    computeRouteClearance,
    copyPositions,
    edges,
    fitViewportFor,
    initialPositions,
    layoutPayload as buildLayoutPayload,
    planetOrbitById,
    positionsFingerprint,
    projectToOrbit,
    type Point,
    type Positions,
  } from "./layoutEditorModel";

  const initialViewport = fitViewportFor(initialPositions, 48);

  let positions = $state<Positions>(copyPositions(initialPositions));
  let viewport = $state<Viewport>({ ...initialViewport });
  let svgEl = $state<SVGSVGElement | undefined>();
  let selectedNodeId = $state(board.nodes[0]?.id ?? "");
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
  const giants = $derived.by(() => gasGiantMarkers(clusters));
  const crossings = $derived.by(() => findLayoutEdgeCrossings(coordsMap, edges));
  const tooClose = $derived.by(() => findLayoutNodesTooClose(LAYOUT_MIN_NODE_DISTANCE, coordsMap));
  const edgeLengthStats = $derived.by(() => computeEdgeLengthStats(positions));
  const mapBounds = $derived.by(() => computeMapBounds(positions));
  const routeClearance = $derived.by(() => computeRouteClearance(positions, board.nodes));
  const selectedNode = $derived(board.nodes.find((node) => node.id === selectedNodeId) ?? null);
  const selectedPos = $derived(selectedNodeId ? positions[selectedNodeId] : undefined);
  const dirty = $derived(positionsFingerprint(positions) !== savedFingerprint);

  function rect(): DOMRect {
    return svgEl?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
  }

  function setSvgElement(element: SVGSVGElement | undefined) {
    svgEl = element;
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
    } catch {
      // Pointer capture is a nicety, not a requirement.
    }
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

  function layoutPayload() {
    return buildLayoutPayload(positions, clusters, crossings.length);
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
</script>

<main class="editor-shell">
  <LayoutEditorSidebar
    {saving}
    {dirty}
    {saveState}
    {saveError}
    {saveLayout}
    {resetLayout}
    {downloadLayout}
    bind:nodeFilter
    {filteredNodes}
    bind:selectedNodeId
    {selectedNode}
    {selectedPos}
    {setSelectedCoordinate}
    {nudgeSelected}
    bind:showRocketPreview
    bind:showOwnerPreview
    bind:showDepotPreview
    bind:showAllLabels
    bind:showClusterGuides
    bind:showDirectionArrows
    {resetView}
    bind:snapStep
    bind:snapPlanetsToOrbits
    {snapAllPlanetsToOrbits}
    {crossings}
    {tooClose}
    {routeClearance}
    {edgeLengthStats}
    {mapBounds}
  />

  <LayoutEditorCanvas
    viewBox={viewBoxString(viewport)}
    {setSvgElement}
    {onWheel}
    {onSvgPointerDown}
    {onSvgPointerMove}
    {onSvgPointerUp}
    {onNodePointerDown}
    {positions}
    bind:selectedNodeId
    {showClusterGuides}
    {clusters}
    {showDirectionArrows}
    {giants}
    {showAllLabels}
    {showOwnerPreview}
    {showDepotPreview}
    {showRocketPreview}
    {selectedNode}
    {selectedPos}
  />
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
  @media (max-width: 800px) {
    .editor-shell {
      grid-template-columns: 15rem minmax(0, 1fr);
    }
  }
</style>
