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
  import type { DeedRow, PlayerRow } from "./api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
    data?: BoardData;
    landingChoices?: string[];
    canPickLanding?: boolean;
    onPickLanding?: (nodeId: string) => void;
  }

  let {
    players,
    deeds,
    data = board,
    landingChoices = [],
    canPickLanding = false,
    onPickLanding,
  }: Props = $props();

  const positions = layoutById();
  const viewBox = layoutViewBox(48);
  const edges = $derived(buildBoardEdges(data.nodes));
  const choiceSet = $derived(new Set(landingChoices));

  function shipsAt(nodeId: string): PlayerRow[] {
    return players.filter((player) => !player.eliminated && player.node_id === nodeId);
  }

  function nodeFill(nodeId: string, group: string): string {
    const owner = deeds[nodeId]?.owner_id;
    if (owner) return playerShipColor(owner);
    return groupColor(group);
  }

  function nodeStroke(nodeId: string): string {
    const owner = deeds[nodeId]?.owner_id;
    if (owner) return playerShipColor(owner);
    return "#1a1f36";
  }

  function handleNodeClick(nodeId: string) {
    if (!canPickLanding || !choiceSet.has(nodeId)) return;
    onPickLanding?.(nodeId);
  }

  function shipOffset(index: number, total: number): { dx: number; dy: number } {
    if (total <= 1) return { dx: 0, dy: 0 };
    const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
    const r = 10;
    return { dx: Math.cos(angle) * r, dy: Math.sin(angle) * r };
  }
</script>

<section class="board-wrap" aria-label="Solar system board">
  <svg class="board" viewBox={viewBox} role="img" aria-labelledby="board-title">
    <title id="board-title">Barons of Sol flight map</title>
  <defs>
      <filter id="glow-legal" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#74c0fc" flood-opacity="0.9" />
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
        <g
          class="node"
          class:landable
          class:clickable={canPickLanding && landable}
          transform={`translate(${pos.x}, ${pos.y})`}
        >
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <circle
            r={node.deed ? 14 : 9}
            fill={nodeFill(node.id, group)}
            stroke={nodeStroke(node.id)}
            stroke-width={landable ? 3 : deeds[node.id]?.owner_id ? 2.5 : 1.2}
            opacity={node.deed && !deeds[node.id]?.owner_id ? 0.55 : 0.92}
            filter={landable ? "url(#glow-legal)" : undefined}
            class:pointer={canPickLanding && landable}
            onclick={() => handleNodeClick(node.id)}
          />
          {#if hasStation}
            <polygon class="station" points="-4,-10 4,-10 0,-16" />
          {/if}
          {#each ships as ship, index (ship.id)}
            {@const off = shipOffset(index, ships.length)}
            <circle
              class="ship"
              cx={off.dx}
              cy={off.dy - (node.deed ? 20 : 16)}
              r="5.5"
              fill={playerShipColor(ship.id)}
              stroke="#0b1020"
              stroke-width="1.2"
            >
              <title>{ship.name}</title>
            </circle>
            <text
              class="ship-label"
              x={off.dx}
              y={off.dy - (node.deed ? 18.5 : 14.5)}
              text-anchor="middle"
            >{ship.name.charAt(0).toUpperCase()}</text>
          {/each}
          <text class="label" y={node.deed ? 26 : 20} text-anchor="middle">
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
  }
  .board {
    width: 100%;
    height: auto;
    max-height: min(72vh, 52rem);
    display: block;
    border-radius: 0.75rem;
    border: 1px solid #2c3348;
    background: #060a14;
  }
  .sky {
    fill: #060a14;
  }
  .edge {
    stroke: #3d4f6f;
    stroke-width: 1.4;
    stroke-opacity: 0.65;
  }
  .node.clickable {
    cursor: pointer;
  }
  circle.pointer {
    cursor: pointer;
  }
  .node.landable circle {
    stroke: #74c0fc;
  }
  .station {
    fill: #ffd43b;
    stroke: #0b1020;
    stroke-width: 0.8;
  }
  .ship-label {
    font-size: 6px;
    font-weight: 700;
    fill: #0b1020;
    pointer-events: none;
    user-select: none;
  }
  .label {
    font-size: 7.5px;
    fill: #e8ecf4;
    pointer-events: none;
    user-select: none;
  }
  .hint {
    margin: 0.5rem 0 0;
    font-size: 0.8rem;
    color: #475467;
  }
</style>