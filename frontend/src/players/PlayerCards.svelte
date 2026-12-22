<script lang="ts">
  import { deedsGroupedByPlayer } from "../actions/actions";
  import { nodeLabel } from "../board/nodeNames";
  import DeedGroupList from "../deeds/DeedGroupList.svelte";
  import { board, nodesById, type GroupId } from "../board/board";
  import { groupColor, playerShipColor } from "../board/boardLayout";
  import { FUEL_UNIT_NAME, GROUP_NAMES } from "../config";
  import { buildFuelGaugeModel } from "./fuelGaugeModel";
  import { formatNumber } from "../format";
  import { shieldMapGestures } from "../layout/panelGesture";
  import PlayerStatsSheet from "./PlayerStatsSheet.svelte";
  import type { DeedRow, PlayerRow, PublicState } from "../api";

  interface Props {
    gameState: PublicState;
    viewerId: string;
    deeds: Record<string, DeedRow>;
    compact?: boolean;
    currentPlayerId?: string;
    onOpenDeed?: (nodeId: string) => void;
    onFocusShip?: (playerId: string) => void;
  }

  let {
    gameState,
    viewerId,
    deeds,
    compact = true,
    currentPlayerId = "",
    onOpenDeed,
    onFocusShip,
  }: Props = $props();

  let expandedIds = $state<string[]>([]);
  let statsPlayerId = $state<string | null>(null);
  const statsPlayer = $derived(
    gameState.players.find((player) => player.id === statsPlayerId) ?? null,
  );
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

  function statsMeta(player: PlayerRow, deedCount: number): string {
    const depots = player.unplaced_stations === 1 ? "Depot" : "Depots";
    const deedsWord = deedCount === 1 ? "deed" : "deeds";
    return `${formatNumber(player.credits)} Cr · ${formatNumber(player.unplaced_stations)} ${depots} · ${formatNumber(deedCount)} ${deedsWord}`;
  }

  /** The cards panel's backdrop-filter would trap a fixed dialog inside it. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        node.remove();
      },
    };
  }

  function toggle(playerId: string) {
    expandedIds = expandedIds.includes(playerId)
      ? expandedIds.filter((expandedId) => expandedId !== playerId)
      : [...expandedIds, playerId];
  }
</script>

<div
  class="cards bos-scroll"
  class:compact
  use:shieldMapGestures
  role="region"
  aria-label="Players"
>
  <div class="cards-scroll bos-scroll-body">
    {#each gameState.players as player (player.id)}
    {@const isTurn = activePlayerId === player.id}
    {@const deedsForPlayer = deedList(player.id)}
    {@const open = expandedIds.includes(player.id)}
    {@const fuelGauge = player.eliminated
      ? null
      : buildFuelGaugeModel(
          player.fuel,
          board.rules.maxFuel,
          board.rules.lowFuelThreshold,
        )}
    <article
      class="card"
      class:turn={isTurn}
      class:viewer={player.id === viewerId}
      class:eliminated={player.eliminated}
      class:expanded={open}
    >
      <div
        class="card-top"
        role="presentation"
        onclick={() => toggle(player.id)}
      >
        <span
          class="swatch"
          style={`background: ${playerShipColor(player.id)}`}
          aria-hidden="true"
        ></span>
        <div class="head-col">
          <button type="button" class="card-head" aria-expanded={open}>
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
                  {statsMeta(player, deedsForPlayer.length)}
                </span>
                {#if fuelGauge}
                  <span class="fuel-row">
                    <span class="fuel-label">{FUEL_UNIT_NAME}</span>
                    <span
                      class="fuel-meter"
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={board.rules.maxFuel}
                      aria-valuenow={fuelGauge.displayFuel}
                      aria-label="{FUEL_UNIT_NAME} {formatNumber(fuelGauge.displayFuel)} of {formatNumber(board.rules.maxFuel)}"
                    >
                      {#each fuelGauge.segments as segment (segment.index)}
                        <span
                          class="fuel-segment"
                          class:filled={segment.filled}
                          class:takeover={segment.inTakeoverBand}
                          aria-hidden="true"
                        ></span>
                      {/each}
                    </span>
                    <span class="fuel-value bos-tabular">{fuelGauge.displayFuel}</span>
                  </span>
                {/if}
              {/if}
            </span>
          </button>
          {#if !player.eliminated}
            <div class="loc-row">
              {#if onFocusShip}
                <button
                  type="button"
                  class="locate-btn"
                  style={`color: ${playerShipColor(player.id)}`}
                  aria-label={`Center map on ${player.name}'s rocket`}
                  title="Center map on rocket"
                  onclick={(event) => {
                    event.stopPropagation();
                    onFocusShip(player.id);
                  }}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <circle cx="8" cy="8" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3" />
                    <circle cx="8" cy="8" r="1.4" fill="currentColor" />
                    <path
                      d="M8 1v2.6M8 12.4V15M1 8h2.6M12.4 8H15"
                      stroke="currentColor"
                      stroke-width="1.3"
                      stroke-linecap="round"
                    />
                  </svg>
                  <span class="loc">{nodeLabel(player.node_id)}</span>
                </button>
              {:else}
                <span class="meta loc">{nodeLabel(player.node_id)}</span>
              {/if}
            </div>
          {/if}
        </div>
        <div class="corner-col">
          <button
            type="button"
            class="stats-btn"
            aria-label={`View ${player.name}'s stats`}
            title="Player stats"
            onclick={(event) => {
              event.stopPropagation();
              statsPlayerId = player.id;
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path
                d="M5.7 2.6H4.2A1.2 1.2 0 0 0 3 3.8V13.6a1.2 1.2 0 0 0 1.2 1.2h7.6a1.2 1.2 0 0 0 1.2-1.2V3.8a1.2 1.2 0 0 0-1.2-1.2h-1.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.3"
              />
              <rect
                x="5.6"
                y="1.2"
                width="4.8"
                height="2.4"
                rx="1"
                fill="none"
                stroke="currentColor"
                stroke-width="1.3"
              />
              <path
                d="M5.6 7.4h4.8M5.6 10h4.8M5.6 12.6h3"
                stroke="currentColor"
                stroke-width="1.2"
                stroke-linecap="round"
              />
            </svg>
          </button>
          <button
            type="button"
            class="chevron"
            aria-expanded={open}
            aria-label={open
              ? `Collapse ${player.name}'s details`
              : `Expand ${player.name}'s details`}
          >
            {open ? "▾" : "▸"}
          </button>
        </div>
      </div>
      {#if open && deedsForPlayer.length > 0}
        <div class="deeds">
          <DeedGroupList groups={deedDisplayGroups(player.id)} {deeds} {onOpenDeed} />
        </div>
      {:else if open && deedsForPlayer.length === 0}
        <p class="empty-deeds">No deeds</p>
      {/if}
    </article>
    {/each}
  </div>
</div>

<div use:portal>
  <PlayerStatsSheet
    open={statsPlayer !== null}
    player={statsPlayer}
    players={gameState.players}
    log={gameState.log ?? []}
    onClose={() => (statsPlayerId = null)}
  />
</div>

<style>
  .cards {
    max-width: 18rem;
    max-height: calc(100dvh - 5rem);
    border-radius: var(--bos-radius-bevel);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    border: 1px solid var(--bos-border);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
  }
  .cards-scroll {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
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
  .card-top {
    display: flex;
    gap: 0.45rem;
    align-items: stretch;
    box-sizing: border-box;
    padding: 0.45rem 0.5rem;
    min-height: 2.5rem;
    cursor: pointer;
  }
  .head-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }
  .card-head {
    display: flex;
    gap: 0.45rem;
    align-items: flex-start;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    font: inherit;
    color: var(--bos-text);
  }
  .loc-row {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .locate-btn {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    height: 1.1rem;
    padding: 0 0.35rem;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    background: rgba(12, 20, 36, 0.6);
    cursor: pointer;
    line-height: 1;
  }
  .locate-btn:hover {
    border-color: var(--bos-neon-cyan);
  }
  .locate-btn:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 1px;
  }
  .locate-btn svg {
    width: 0.75rem;
    height: 0.75rem;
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
  .fuel-row {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
    gap: 0.2rem 0.3rem;
    align-items: center;
    max-width: 100%;
    font-size: 0.72rem;
    line-height: 1.2;
  }
  .fuel-label {
    color: var(--bos-text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .fuel-meter {
    display: flex;
    flex-direction: row-reverse;
    gap: 1px;
    min-width: 0;
    align-items: center;
  }
  .fuel-segment {
    flex: 1 1 0;
    min-width: 2px;
    height: 0.48rem;
    border-radius: 1px;
    box-sizing: border-box;
    border: 1px solid transparent;
  }
  .fuel-segment.takeover:not(.filled) {
    border-color: var(--bos-fuel-low);
    opacity: 0.42;
  }
  .fuel-segment.takeover.filled {
    background: var(--bos-fuel-low);
    border-color: var(--bos-fuel-low);
  }
  .fuel-segment:not(.takeover):not(.filled) {
    border-color: var(--bos-fuel);
    opacity: 0.42;
  }
  .fuel-segment:not(.takeover).filled {
    background: var(--bos-fuel);
    border-color: var(--bos-fuel);
  }
  .fuel-value {
    color: var(--bos-text-muted);
    font-size: 0.86rem;
    line-height: 1;
    flex-shrink: 0;
  }
  .corner-col {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .stats-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.35rem;
    height: 1.35rem;
    padding: 0;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    background: rgba(12, 20, 36, 0.6);
    color: var(--bos-text-muted);
    cursor: pointer;
    line-height: 1;
  }
  .stats-btn:hover {
    border-color: var(--bos-neon-cyan);
    color: var(--bos-neon-cyan);
  }
  .stats-btn:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 1px;
  }
  .stats-btn svg {
    width: 0.8rem;
    height: 0.8rem;
  }
  .chevron {
    color: var(--bos-neon-cyan);
    font-size: 1rem;
    line-height: 1;
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;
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
  }
  .empty-deeds {
    margin: 0;
    padding: 0 0.5rem 0.45rem;
    font-size: 0.75rem;
    color: var(--bos-text-dim);
    font-style: italic;
  }
</style>