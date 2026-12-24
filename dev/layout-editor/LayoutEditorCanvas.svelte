<script lang="ts">
  import { board, type BoardNode } from "../../frontend/src/board/board";
  import type { OrreryRing } from "../../frontend/src/board/boardLayout";
  import { nodeDisplayLabel, playerShipColor } from "../../frontend/src/board/boardLayout";
  import { nodeLabel } from "../../frontend/src/board/nodeNames";
  import {
    bodyDiskRadius,
    ownerRingRadius,
    usesDeedMarker,
  } from "../../frontend/src/board/nodeMarkers";
  import BoardDeedDisk from "../../frontend/src/board/BoardDeedDisk.svelte";
  import BoardDepotMarker from "../../frontend/src/board/BoardDepotMarker.svelte";
  import BoardEdgeLine from "../../frontend/src/board/BoardEdgeLine.svelte";
  import BoardGasGiantVisual from "../../frontend/src/board/BoardGasGiantVisual.svelte";
  import BoardLocationIcon from "../../frontend/src/board/BoardLocationIcon.svelte";
  import BoardNodeLabel from "../../frontend/src/board/BoardNodeLabel.svelte";
  import RocketShip from "../../frontend/src/board/RocketShip.svelte";
  import { shipRingOffset } from "../../frontend/src/board/shipPlacement";
  import { gasGiantMarkers, SOL_MARKER } from "../../frontend/src/board/gasGiants";
  import {
    directionEdges,
    edges,
    orbitSquash,
    planetOrbits,
    PREVIEW_PLAYERS,
    type Point,
    type Positions,
  } from "./layoutEditorModel";

  type Giant = ReturnType<typeof gasGiantMarkers>[number];

  interface Props {
    viewBox: string;
    setSvgElement: (element: SVGSVGElement | undefined) => void;
    onWheel: (event: WheelEvent) => void;
    onSvgPointerDown: (event: PointerEvent) => void;
    onSvgPointerMove: (event: PointerEvent) => void;
    onSvgPointerUp: (event: PointerEvent) => void;
    onNodePointerDown: (event: PointerEvent, node: BoardNode) => void;
    positions: Positions;
    selectedNodeId: string;
    showClusterGuides: boolean;
    clusters: Record<string, OrreryRing>;
    showDirectionArrows: boolean;
    giants: Giant[];
    showAllLabels: boolean;
    showOwnerPreview: boolean;
    showDepotPreview: boolean;
    showRocketPreview: boolean;
    selectedNode: BoardNode | null;
    selectedPos: Point | undefined;
  }

  let {
    viewBox,
    setSvgElement,
    onWheel,
    onSvgPointerDown,
    onSvgPointerMove,
    onSvgPointerUp,
    onNodePointerDown,
    positions,
    selectedNodeId = $bindable(""),
    showClusterGuides,
    clusters,
    showDirectionArrows,
    giants,
    showAllLabels,
    showOwnerPreview,
    showDepotPreview,
    showRocketPreview,
    selectedNode,
    selectedPos,
  }: Props = $props();

  let hoveredNodeId = $state<string | null>(null);

  function svgRef(element: SVGSVGElement) {
    setSvgElement(element);
    return {
      destroy() {
        setSvgElement(undefined);
      },
    };
  }

  function nodeRadius(node: BoardNode): number {
    return bodyDiskRadius(node);
  }
</script>

<section class="map-stage" aria-label="Solar system layout editor">

  <svg
    use:svgRef
    class="board"
    {viewBox}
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
          <BoardEdgeLine
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            selected={edge.from === selectedNodeId || edge.to === selectedNodeId}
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
        <BoardGasGiantVisual {giant} shadeId="editor-planet-shade" />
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
          <title>{nodeLabel(node.id)}</title>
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
            <BoardDeedDisk {node} {r} shadeId="editor-planet-shade" />
          {:else}
            <BoardLocationIcon {node} pointerEvents="none" />
          {/if}
          {#if selected}
            <circle class="selection-mark" r="3.2" pointer-events="none" />
          {/if}
          {#if showAllLabels || selected || hovered}
            <BoardNodeLabel
              text={nodeDisplayLabel(node)}
              y={disk ? r + 12 : 14}
              visible={true}
            />
          {/if}
          {#if selected && showDepotPreview}
            <BoardDepotMarker {node} />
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

<style>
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
  .direction-arrow {
    fill: #ffd43b;
    stroke: #060a14;
    stroke-width: 0.8;
    stroke-linejoin: round;
    paint-order: stroke fill;
    filter: drop-shadow(0 0 2px rgba(255, 212, 59, 0.7));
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
</style>
