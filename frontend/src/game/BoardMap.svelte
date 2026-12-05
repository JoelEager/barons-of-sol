<script lang="ts">
  import { board, type BoardData } from "./board";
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
  import { shouldShowNodeLabel } from "./boardLabels";
  import { viewportFitInArea, type MapInsets } from "./gameLayout";
  import type { DeedRow, PlayerRow } from "./api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
    data?: BoardData;
    landingChoices?: string[];
    canPickLanding?: boolean;
    onPickLanding?: (nodeId: string) => void;
    overlayInsets?: MapInsets;
    fitTick?: number;
    currentPlayerId?: string;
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
    currentPlayerId = "",
  }: Props = $props();

  const positions = layoutById();
  const baseViewport = parseViewBox(layoutViewBox(48));
  const edges = $derived(buildBoardEdges(data.nodes));
  const choiceSet = $derived(new Set(landingChoices));

  let viewport = $state<Viewport>({ ...baseViewport });
  let svgEl: SVGSVGElement | undefined = $state();
  let suppressClick = $state(false);
  let dragging = $state(false);
  let dragStartX = 0;
  let dragStartY = 0;
  let dragViewport: Viewport | null = null;
  let pinchStartDistance = 0;
  let pinchStartViewport: Viewport | null = null;
  let hoveredNodeId = $state<string | null>(null);

  const viewBox = $derived(viewBoxString(viewport));

  function shipsAt(nodeId: string): PlayerRow[] {
    return players.filter((player) => !player.eliminated && player.node_id === nodeId);
  }

  function handleNodeClick(nodeId: string) {
    if (suppressClick || !canPickLanding || !choiceSet.has(nodeId)) return;
    onPickLanding?.(nodeId);
  }

  function shipOffset(index: number, total: number): { dx: number; dy: number } {
    if (total <= 1) return { dx: 0, dy: 0 };
    const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
    const r = 10;
    return { dx: Math.cos(angle) * r, dy: Math.sin(angle) * r };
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
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging || !dragViewport) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (exceededDragThreshold(dx, dy)) suppressClick = true;
    const box = rect();
    viewport = panViewport(dragViewport, dx, dy, box.width, box.height);
  }

  function onPointerUp(event: PointerEvent) {
    dragging = false;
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
    const x = cx - box.left;
    const y = cy - box.top;
    viewport = zoomViewportAt(pinchStartViewport, factor, x, y, box.width, box.height);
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
  }

  function fitToVisibleArea() {
    const box = rect();
    viewport = viewportFitInArea(baseViewport, { width: box.width, height: box.height }, overlayInsets);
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

  $effect(() => {
    fitTick;
    if (!svgEl) return;
    queueMicrotask(() => fitToVisibleArea());
  });
</script>

<section class="board-wrap" aria-label="Solar system board">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <svg
    bind:this={svgEl}
    class="board"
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
      <filter id="ship-turn-glow" x="-80%" y="-80%" width="260%" height="260%">
        <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#3cf2ff" flood-opacity="0.9" />
      </filter>
    </defs>
    <rect class="sky" x="-9999" y="-9999" width="19998" height="19998" />
    <g class="edges">
      {#each edges as edge (`${edge.from}-${edge.to}`)}
        {@const a = positions.get(edge.from)}
        {@const b = positions.get(edge.to)}
        {#if a && b}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="edge" />
        {/if}
      {/each}
    </g>
    {#each data.nodes as node (node.id)}
      {@const pos = positions.get(node.id)}
      {#if pos}
        {@const group = node.deed?.group ?? (node.kind === "lab" ? "Labs" : "Docks")}
        {@const landable = choiceSet.has(node.id)}
        {@const ships = shipsAt(node.id)}
        {@const hasStation = deeds[node.id]?.has_station}
        {@const ownerId = deeds[node.id]?.owner_id}
        {@const showLabel = shouldShowNodeLabel(viewport, baseViewport, {
          landable,
          hasShips: ships.length > 0,
          hovered: hoveredNodeId === node.id,
        })}
        <g
          class="node"
          class:landable
          class:clickable={canPickLanding && landable}
          transform={`translate(${pos.x}, ${pos.y})`}
          onpointerenter={() => {
            hoveredNodeId = node.id;
          }}
          onpointerleave={() => {
            if (hoveredNodeId === node.id) hoveredNodeId = null;
          }}
        >
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <circle
            r={node.deed ? 14 : 9}
            fill={groupColor(group)}
            stroke={landable ? "#74c0fc" : "#1a1f36"}
            stroke-width={landable ? 3 : 1.2}
            opacity={node.deed && !ownerId ? 0.55 : 0.92}
            filter={landable ? "url(#glow-legal)" : undefined}
            class:pointer={canPickLanding && landable}
            onclick={() => handleNodeClick(node.id)}
          />
          {#if ownerId && node.deed}
            <path
              class="owner-star"
              d="M0,-6 L1.6,-1.8 5.8,-1.8 2.1,0.9 3.6,5.8 0,3.2 -3.6,5.8 -2.1,0.9 -5.8,-1.8 -1.6,-1.8 Z"
              fill={playerShipColor(ownerId)}
              stroke="#0b1020"
              stroke-width="0.6"
              pointer-events="none"
            />
          {/if}
          {#if hasStation}
            <polygon class="station" points="-4,-10 4,-10 0,-16" pointer-events="none" />
          {/if}
          {#each ships as ship, index (ship.id)}
            {@const off = shipOffset(index, ships.length)}
            <circle
              class="ship"
              class:current={ship.id === currentPlayerId}
              cx={off.dx}
              cy={off.dy - (node.deed ? 22 : 18)}
              r="5.5"
              fill={playerShipColor(ship.id)}
              stroke="#0b1020"
              stroke-width="1.2"
              filter={ship.id === currentPlayerId ? "url(#ship-turn-glow)" : undefined}
              pointer-events="none"
            >
              <title>{ship.name}</title>
            </circle>
            <text
              class="ship-label"
              x={off.dx}
              y={off.dy - (node.deed ? 20.5 : 16.5)}
              text-anchor="middle"
              pointer-events="none"
            >{ship.name.charAt(0).toUpperCase()}</text>
          {/each}
          <text
            class="label"
            class:visible={showLabel}
            y={node.deed ? 26 : 20}
            text-anchor="middle"
            pointer-events="none"
          >
            <title>{node.name}</title>
            {nodeDisplayLabel(node)}
          </text>
        </g>
      {/if}
    {/each}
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
  }
  .board:active {
    cursor: grabbing;
  }
  .sky {
    fill: #060a14;
  }
  .edge {
    stroke: #3d5f8f;
    stroke-width: 1.4;
    stroke-opacity: 0.75;
    filter: drop-shadow(0 0 1px rgba(60, 242, 255, 0.25));
  }
  .node.clickable circle.pointer {
    cursor: pointer;
  }
  .station {
    fill: #ffd43b;
    stroke: #0b1020;
    stroke-width: 0.8;
  }
  .owner-star {
    filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.5));
  }
  .ship-label {
    font-size: 6px;
    font-weight: 700;
    fill: #0b1020;
    user-select: none;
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
  .ship.current {
    stroke: #3cf2ff;
    stroke-width: 1.6;
    animation: ship-pulse 1.6s ease-in-out infinite;
  }
  @keyframes ship-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.72;
    }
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
</style>