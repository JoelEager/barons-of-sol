<script lang="ts">
  import { deedsGroupedByPlayer, nodeLabel } from "../actions/actions";
  import { board, nodesById, type GroupId } from "../board/board";
  import { groupColor, playerShipColor } from "../board/boardLayout";
  import { GROUP_NAMES } from "../config";
  import { shieldMapGestures } from "../layout/panelGesture";
  import type { DeedRow, PublicState } from "../api";

  interface Props {
    gameState: PublicState;
    viewerId: string;
    deeds: Record<string, DeedRow>;
    compact?: boolean;
    currentPlayerId?: string;
    onOpenDeed?: (nodeId: string) => void;
  }

  let {
    gameState,
    viewerId,
    deeds,
    compact = true,
    currentPlayerId = "",
    onOpenDeed,
  }: Props = $props();

  let expandedIds = $state<string[]>([]);
  const activePlayerId = $derived(currentPlayerId || gameState.currentPlayerId);

  const groups = $derived(deedsGroupedByPlayer(gameState.players, deeds));

  function deedList(playerId: string): string[] {
    return groups.find((g) => g.playerId === playerId)?.nodeIds ?? [];
  }

  interface DeedDisplayGroup {
    id: string;
    name: string;
    color: string;
    nodeIds: string[];
  }

  const deedGroupOrder = new Map<string, number>(
    board.groups.map((groupId, index) => [groupId, index]),
  );

  function deedDisplayGroups(playerId: string): DeedDisplayGroup[] {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- scratch map, not state
    const byGroup = new Map<string, string[]>();
    for (const nodeId of deedList(playerId)) {
      const groupId = nodesById().get(nodeId)?.deed?.group ?? "Unknown";
      byGroup.set(groupId, [...(byGroup.get(groupId) ?? []), nodeId]);
    }
    return [...byGroup.entries()]
      .sort(
        ([a], [b]) =>
          (deedGroupOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (deedGroupOrder.get(b) ?? Number.MAX_SAFE_INTEGER),
      )
      .map(([id, nodeIds]) => ({
        id,
        name: GROUP_NAMES[id as GroupId] ?? id,
        color: groupColor(id),
        nodeIds,
      }));
  }

  function toggle(playerId: string) {
    expandedIds = expandedIds.includes(playerId)
      ? expandedIds.filter((expandedId) => expandedId !== playerId)
      : [...expandedIds, playerId];
  }
</script>

<div
  class="cards"
  class:compact
  use:shieldMapGestures
  role="region"
  aria-label="Players"
>
  <div class="cards-scroll">
    {#each gameState.players as player (player.id)}
    {@const isTurn = activePlayerId === player.id}
    {@const deedsForPlayer = deedList(player.id)}
    {@const open = expandedIds.includes(player.id)}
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
              {player.credits} Cr · {player.fuel} Pellets · {player.unplaced_stations} Depots
            </span>
            <span class="meta loc">
              {nodeLabel(player.node_id)} · {deedsForPlayer.length} {deedsForPlayer.length === 1 ? "deed" : "deeds"}
            </span>
          {/if}
        </span>
        <span class="chevron" aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {#if open && deedsForPlayer.length > 0}
        <div class="deeds">
          {#each deedDisplayGroups(player.id) as group (group.id)}
            <section class="deed-group">
              <h4 style={`color: ${group.color}`}>{group.name}</h4>
              <ul>
                {#each group.nodeIds as nodeId (nodeId)}
                  <li>
                    {#if onOpenDeed}
                      <button
                        type="button"
                        class="deed-link"
                        onclick={() => onOpenDeed(nodeId)}
                      >{nodeLabel(nodeId)}</button>
                    {:else}
                      {nodeLabel(nodeId)}
                    {/if}
                    {#if deeds[nodeId]?.has_station}<span class="tag">depot</span>{/if}
                  </li>
                {/each}
              </ul>
            </section>
          {/each}
        </div>
      {:else if open && deedsForPlayer.length === 0}
        <p class="empty-deeds">No deeds</p>
      {/if}
    </article>
    {/each}
  </div>
</div>

<style>
  .cards {
    max-width: 18rem;
    max-height: calc(100dvh - 5rem);
    overflow: hidden;
    border-radius: var(--bos-radius-bevel);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    border: 1px solid var(--bos-border);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
  }
  .cards-scroll {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    max-height: inherit;
    overflow-y: auto;
    padding: 0.35rem;
  }
  .cards:not(.compact) {
    max-width: none;
    max-height: none;
    overflow: visible;
    background: transparent;
    border: none;
    box-shadow: none;
    backdrop-filter: none;
  }
  .cards:not(.compact) .cards-scroll {
    max-height: none;
    overflow: visible;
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
    font-size: 1rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
  }
  .meta {
    font-size: 0.86rem;
    color: var(--bos-text-muted);
    line-height: 1.35;
  }
  .loc {
    font-size: 0.82rem;
    color: var(--bos-text-dim);
  }
  .chevron {
    color: var(--bos-neon-cyan);
    font-size: 1rem;
    line-height: 1;
    align-self: flex-end;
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
    padding: 0 0.5rem 0.45rem 1rem;
    font-size: 0.86rem;
    line-height: 1.35;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .deed-group h4 {
    margin: 0 0 0.1rem;
    font-size: inherit;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .deed-group ul {
    margin: 0;
    padding-left: 0.55rem;
    list-style: none;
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
  .deed-link {
    border: none;
    padding: 0;
    background: transparent;
    font: inherit;
    color: var(--bos-neon-cyan);
    cursor: pointer;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 0.12em;
  }
  .deed-link:hover {
    color: var(--bos-accent);
  }
</style>