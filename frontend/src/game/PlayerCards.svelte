<script lang="ts">
  import { deedsGroupedByPlayer, nodeLabel, placedStationCount } from "./actions";
  import { playerShipColor } from "./boardLayout";
  import { shieldMapGestures } from "./panelGesture";
  import type { DeedRow, PlayerRow, PublicState } from "./api";

  interface Props {
    gameState: PublicState;
    viewerId: string;
    deeds: Record<string, DeedRow>;
    compact?: boolean;
  }

  let { gameState, viewerId, deeds, compact = true }: Props = $props();

  let expandedId = $state<string | null>(null);

  const groups = $derived(deedsGroupedByPlayer(gameState.players, deeds));

  function deedList(playerId: string): string[] {
    return groups.find((g) => g.playerId === playerId)?.nodeIds ?? [];
  }

  function placed(playerId: string): number {
    return placedStationCount(playerId, deeds);
  }

  function toggle(playerId: string) {
    expandedId = expandedId === playerId ? null : playerId;
  }
</script>

<div
  class="cards"
  class:compact
  use:shieldMapGestures
  role="region"
  aria-label="Players"
>
  {#each gameState.players as player (player.id)}
    {@const isTurn = gameState.currentPlayerId === player.id}
    {@const deedsForPlayer = deedList(player.id)}
    {@const open = expandedId === player.id}
    <article
      class="card"
      class:turn={isTurn}
      class:viewer={player.id === viewerId}
      class:eliminated={player.eliminated}
      class:expanded={open}
    >
      <button
        type="button"
        class="card-head"
        aria-expanded={open}
        onclick={() => toggle(player.id)}
      >
        <span
          class="swatch"
          style={`background: ${playerShipColor(player.id)}`}
          aria-hidden="true"
        ></span>
        <span class="info">
          <span class="name">
            {player.name}
            {#if isTurn && gameState.phase !== "game_over"}
              <span class="badge turn">●</span>
            {/if}
            {#if player.is_ai}<span class="badge ai">AI</span>{/if}
            {#if player.id === viewerId}<span class="badge you">you</span>{/if}
          </span>
          {#if player.eliminated}
            <span class="meta">Eliminated</span>
          {:else}
            <span class="meta bos-tabular">
              {player.credits} Cr · {player.fuel} Fusion Pellets · {placed(player.id)} Depots
            </span>
            <span class="meta loc">{nodeLabel(player.node_id)}</span>
          {/if}
        </span>
        {#if deedsForPlayer.length > 0}
          <span class="chevron" aria-hidden="true">{open ? "▾" : "▸"}</span>
        {/if}
      </button>
      {#if open && deedsForPlayer.length > 0}
        <ul class="deeds">
          {#each deedsForPlayer as nodeId (nodeId)}
            <li>
              {nodeLabel(nodeId)}
              {#if deeds[nodeId]?.has_station}<span class="tag">depot</span>{/if}
            </li>
          {/each}
        </ul>
      {:else if open && deedsForPlayer.length === 0}
        <p class="empty-deeds">No deeds</p>
      {/if}
    </article>
  {/each}
</div>

<style>
  .cards {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    max-width: 18rem;
    max-height: min(70vh, 28rem);
    overflow-y: auto;
    padding: 0.35rem;
    border-radius: var(--bos-radius-bevel);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    border: 1px solid var(--bos-border);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
  }
  .cards:not(.compact) {
    max-width: none;
    max-height: none;
    background: transparent;
    border: none;
    box-shadow: none;
    backdrop-filter: none;
    padding: 0;
  }
  .card {
    border-radius: var(--bos-radius-sm);
    background: rgba(12, 20, 36, 0.72);
    border: 1px solid var(--bos-border);
  }
  .card.turn {
    border-color: var(--bos-neon-cyan);
    box-shadow: 0 0 0 1px var(--bos-neon-cyan), 0 0 12px rgba(60, 242, 255, 0.25);
  }
  .card.viewer {
    background: rgba(255, 107, 46, 0.08);
  }
  .card.eliminated {
    opacity: 0.55;
  }
  .card-head {
    display: flex;
    gap: 0.45rem;
    align-items: flex-start;
    width: 100%;
    padding: 0.45rem 0.5rem;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    font: inherit;
    color: var(--bos-text);
    min-height: 2.5rem;
  }
  .swatch {
    width: 0.55rem;
    border-radius: 0.15rem;
    align-self: stretch;
    flex-shrink: 0;
  }
  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .name {
    font-weight: 600;
    font-size: 0.82rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
  }
  .meta {
    font-size: 0.72rem;
    color: var(--bos-text-muted);
    line-height: 1.3;
  }
  .loc {
    font-size: 0.7rem;
    color: var(--bos-text-dim);
  }
  .chevron {
    color: var(--bos-neon-cyan);
    font-size: 0.75rem;
    padding-top: 0.15rem;
  }
  .badge {
    font-size: 0.6rem;
    font-weight: 700;
    text-transform: uppercase;
    padding: 0.05rem 0.3rem;
    border-radius: 0.2rem;
  }
  .badge.turn {
    color: var(--bos-neon-cyan);
    padding: 0;
    text-shadow: 0 0 6px var(--bos-neon-cyan);
  }
  .badge.ai {
    background: rgba(255, 62, 207, 0.12);
    color: var(--bos-neon-magenta);
    border: 1px solid rgba(255, 62, 207, 0.35);
  }
  .badge.you {
    background: rgba(255, 107, 46, 0.15);
    color: var(--bos-accent);
    border: 1px solid var(--bos-border-strong);
  }
  .deeds {
    margin: 0;
    padding: 0 0.5rem 0.45rem 1.25rem;
    font-size: 0.72rem;
    line-height: 1.35;
  }
  .tag {
    margin-left: 0.25rem;
    font-size: 0.65rem;
    color: var(--bos-accent);
    text-transform: uppercase;
  }
  .empty-deeds {
    margin: 0;
    padding: 0 0.5rem 0.45rem;
    font-size: 0.75rem;
    color: var(--bos-text-dim);
    font-style: italic;
  }
</style>