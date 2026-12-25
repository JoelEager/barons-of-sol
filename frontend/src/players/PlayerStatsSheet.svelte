<script lang="ts">
  import type { GameEvent, PlayerRow } from "../api";
  import { nodeLabel } from "../board/nodeNames";
  import {
    CURRENCY_NAME,
    FLARE_DECK_NAME,
    FUEL_DEPOT_NAME_PLURAL,
    FUEL_UNIT_NAME,
  } from "../config";
  import ModalSheet from "../layout/ModalSheet.svelte";
  import { buildPlayerStats } from "./playerStatsModel";

  import { formatNumber } from "../format";
  interface Props {
    open: boolean;
    player: PlayerRow | null;
    players: PlayerRow[];
    log: GameEvent[];
    onClose: () => void;
  }

  let { open, player, players, log, onClose }: Props = $props();

  const stats = $derived(player ? buildPlayerStats(log, player.id) : null);

  const nameById = $derived(new Map(players.map((p) => [p.id, p.name])));

  let openDeeds = $state<string[]>([]);
  $effect(() => {
    player?.id;
    openDeeds = [];
  });

  function toggleDeed(nodeId: string) {
    openDeeds = openDeeds.includes(nodeId)
      ? openDeeds.filter((id) => id !== nodeId)
      : [...openDeeds, nodeId];
  }

  function who(id: string): string {
    return nameById.get(id) ?? "?";
  }

  function fuel(amount: number): string {
    return `${formatNumber(amount)} ${FUEL_UNIT_NAME}`;
  }</script>

{#snippet rentCell(amount: number)}
  <td class="bos-tabular">
    {#if amount === 0}
      <span class="dash">—</span>
    {:else}
      {formatNumber(amount)}
    {/if}
  </td>
{/snippet}

<ModalSheet
  {open}
  title="{player?.name ?? 'Player'} — Game Stats"
  titleId="player-stats-title"
  closeLabel="Close player stats"
  width="24rem"
  maxHeight="min(85dvh, 34rem)"
  mobileMaxHeight="min(88dvh, 40rem)"
  bodyFontSize="0.88rem"
  {onClose}
>
  {#if stats}
    <section class="block" aria-labelledby="stats-general-h">
      <h3 id="stats-general-h">General</h3>
      <dl class="stats">
        <div><dt>Turns taken</dt><dd class="bos-tabular">{formatNumber(stats.turnsPlayed)}</dd></div>
        <div><dt>Spaces traveled</dt><dd class="bos-tabular">{formatNumber(stats.spacesTraveled)}</dd></div>
        {#if stats.fuelBurned > 0}
          <div><dt>Fuel burned</dt><dd class="bos-tabular">{fuel(stats.fuelBurned)}</dd></div>
        {/if}
        {#if stats.fuelBought > 0}
          <div>
            <dt>Fuel bought</dt>
            <dd class="bos-tabular">
              {fuel(stats.fuelBought)}{stats.fuelSpend > 0
                ? ` · ${formatNumber(stats.fuelSpend)} ${CURRENCY_NAME}`
                : ""}
            </dd>
          </div>
        {/if}
        <div><dt>Doubles rolled</dt><dd class="bos-tabular">{formatNumber(stats.doublesRolled)}</dd></div>
        <div>
          <dt>{FLARE_DECK_NAME} cards drawn</dt>
          <dd class="bos-tabular">{formatNumber(stats.flareCardIds.length)}</dd>
        </div>
        {#if stats.earthIncome > 0}
          <div>
            <dt>Earth income</dt>
            <dd class="bos-tabular">{formatNumber(stats.earthIncome)} {CURRENCY_NAME}</dd>
          </div>
        {/if}
        {#if stats.flareIncome > 0}
          <div>
            <dt>Solar flare income</dt>
            <dd class="bos-tabular">{formatNumber(stats.flareIncome)} {CURRENCY_NAME}</dd>
          </div>
        {/if}
        {#if stats.stationBonus > 0}
          <div>
            <dt>Station bonuses</dt>
            <dd class="bos-tabular">{formatNumber(stats.stationBonus)} {CURRENCY_NAME}</dd>
          </div>
        {/if}
        {#if stats.freeDepots > 0}
          <div>
            <dt>Free {FUEL_DEPOT_NAME_PLURAL}</dt>
            <dd class="bos-tabular">{formatNumber(stats.freeDepots)}</dd>
          </div>
        {/if}
        {#if stats.deedsPurchased > 0}
          <div>
            <dt>Deed purchases</dt>
            <dd class="bos-tabular">
              {formatNumber(stats.deedsPurchased)} · {formatNumber(stats.deedPurchaseSpend)} {CURRENCY_NAME}
            </dd>
          </div>
        {/if}
        {#if stats.takeoversMade > 0}
          <div>
            <dt>Takeovers made</dt>
            <dd class="bos-tabular">{formatNumber(stats.takeoversMade)}</dd>
          </div>
        {/if}
        {#if stats.depotsPlaced > 0}
          <div>
            <dt>{FUEL_DEPOT_NAME_PLURAL} placed</dt>
            <dd class="bos-tabular">{formatNumber(stats.depotsPlaced)}</dd>
          </div>
        {/if}
        {#if stats.tradesCompleted > 0}
          <div>
            <dt>Trades completed</dt>
            <dd class="bos-tabular">{formatNumber(stats.tradesCompleted)}</dd>
          </div>
        {/if}
        {#if stats.debtCount > 0}
          <div>
            <dt>Times in debt</dt>
            <dd class="bos-tabular">{formatNumber(stats.debtCount)}</dd>
          </div>
        {/if}
      </dl>
    </section>

    <section class="block" aria-labelledby="stats-rent-h">
      <h3 id="stats-rent-h">Rent</h3>
      {#if stats.rentGroups.length === 0}
        <p class="empty">No rent yet.</p>
      {:else}
        <dl class="stats">
          <div>
            <dt>Received</dt>
            <dd class="bos-tabular">{formatNumber(stats.rentReceived)} {CURRENCY_NAME}</dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd class="bos-tabular">{formatNumber(stats.rentPaid)} {CURRENCY_NAME}</dd>
          </div>
          <div>
            <dt>Net</dt>
            <dd
              class="bos-tabular"
              class:neg={stats.rentReceived - stats.rentPaid < 0}
            >{stats.rentReceived - stats.rentPaid >= 0 ? "+" : ""}{formatNumber(stats.rentReceived - stats.rentPaid)} {CURRENCY_NAME}</dd>
          </div>
        </dl>
        <table class="rent-table">
          <thead>
            <tr>
              <th scope="col" class="deed-col">Group / Deed</th>
              <th scope="col">Received</th>
              <th scope="col">Paid</th>
            </tr>
          </thead>
          <tbody>
            {#each stats.rentGroups as group (group.groupId)}
              <tr class="group-head">
                <th scope="rowgroup" class="deed-col" style={`color: ${group.color}`}>
                  {group.name}
                </th>
                {@render rentCell(group.received)}
                {@render rentCell(group.paid)}
              </tr>
              {#each group.rows as row (row.nodeId)}
                {@const rowOpen = openDeeds.includes(row.nodeId)}
                <tr>
                  <th scope="row" class="deed-col">
                    <button
                      type="button"
                      class="row-toggle"
                      aria-expanded={rowOpen}
                      aria-label={`${rowOpen ? "Hide" : "Show"} rent history for ${nodeLabel(row.nodeId)}`}
                      onclick={() => toggleDeed(row.nodeId)}
                    >
                      <span class="tw" aria-hidden="true">{rowOpen ? "▾" : "▸"}</span>
                      {nodeLabel(row.nodeId)}
                    </button>
                  </th>
                  {@render rentCell(row.received)}
                  {@render rentCell(row.paid)}
                </tr>
                {#if rowOpen}
                  <tr class="entries-row">
                    <td colspan="3">
                      <ul>
                        {#each row.entries as entry, i (i)}
                          <li>
                            <span
                              class="entry-amt bos-tabular"
                              class:in={entry.direction === "in"}
                            >{entry.direction === "in" ? "+" : "−"}{formatNumber(entry.amount)} {CURRENCY_NAME}</span>
                            {entry.direction === "in"
                              ? `from ${who(entry.otherId)}`
                              : `to ${who(entry.otherId)}`}
                          </li>
                        {/each}
                      </ul>
                    </td>
                  </tr>
                {/if}
              {/each}
            {/each}
          </tbody>
        </table>
      {/if}
    </section>
  {/if}
</ModalSheet>

<style>
  .block + .block {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--bos-border);
  }
  .block h3 {
    margin: 0 0 0.4rem;
    font-size: 0.92rem;
    color: var(--bos-neon-cyan);
  }
  .stats {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }
  .stats > div {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .stats dt {
    color: var(--bos-text-muted);
  }
  .stats dd {
    margin: 0;
    text-align: right;
  }
  .stats dd.neg {
    color: var(--bos-accent);
  }
  .rent-table {
    width: 100%;
    margin-top: 0.45rem;
    border-collapse: collapse;
    font-size: inherit;
  }
  .rent-table th,
  .rent-table td {
    padding: 0.15rem 0.2rem;
    text-align: right;
    font-weight: 400;
    vertical-align: top;
  }
  .rent-table thead th {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--bos-text-muted);
    border-bottom: 1px solid var(--bos-border);
  }
  .rent-table .deed-col {
    text-align: left;
  }
  .rent-table .group-head th,
  .rent-table .group-head td {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding-top: 0.55rem;
    border-top: 1px solid var(--bos-border);
    border-bottom: none;
  }
  .rent-table .group-head td {
    color: var(--bos-text-muted);
  }
  .rent-table tbody > .group-head:first-of-type th,
  .rent-table tbody > .group-head:first-of-type td {
    padding-top: 0.2rem;
    border-top: none;
  }
  .rent-table td {
    border-bottom: 1px solid rgba(60, 90, 140, 0.18);
  }
  .row-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: none;
    padding: 0;
    background: transparent;
    font: inherit;
    color: var(--bos-text);
    cursor: pointer;
    text-align: left;
    border-radius: var(--bos-radius-sm);
  }
  .row-toggle:hover {
    color: var(--bos-neon-cyan);
  }
  .row-toggle:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 1px;
  }
  .row-toggle .tw {
    color: var(--bos-neon-cyan);
    font-size: 0.8rem;
  }
  .dash {
    color: var(--bos-text-dim);
  }
  .entries-row td {
    border-bottom: none;
    padding: 0 0.2rem 0.25rem 1.2rem;
  }
  .entries-row ul {
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--bos-text-muted);
    font-size: 0.8rem;
  }
  .entries-row li + li {
    margin-top: 0.1rem;
  }
  .entry-amt {
    color: var(--bos-text);
    margin-right: 0.15rem;
  }
  .entry-amt.in {
    color: var(--bos-neon-cyan);
  }
  .empty {
    margin: 0;
    color: var(--bos-text-dim);
    font-style: italic;
  }
</style>
