<script lang="ts">
  import type { DeedRow, PlayerRow } from "../api";
  import { board, nodesById } from "../board/board";
  import { nodeLabel } from "../board/nodeNames";
  import { GAS_GIANT_ORBITS } from "../board/gasGiants";
  import { groupColor, playerShipColor } from "../board/boardLayout";
  import {
    BANK_NAME,
    CURRENCY_NAME,
    FLARE_DECK_NAME,
    FUEL_DEPOT_NAME,
    FUEL_DEPOT_NAME_PLURAL,
    FUEL_UNIT_NAME_SINGULAR,
  } from "../config";
  import { DEED_FLAVOR } from "./deedFlavor";
  import {
    currentTierIndex,
    groupMemberNodeIds,
    rentIfPurchased,
    stationLandingIncome,
    visitorFuelPrice,
    visitorRent,
  } from "./deedEconomics";
  import { playerDisplayName } from "../players/playerNames";
  import { formatNumber } from "../format";

  interface Props {
    nodeId: string;
    deeds: Record<string, DeedRow>;
    players: PlayerRow[];
    compact?: boolean;
    /** When compact, whose purchase tier to show for rent-if-bought. */
    buyerId?: string;
    onDetails?: () => void;
    onClose?: () => void;
  }

  let { nodeId, deeds, players, compact = false, buyerId, onDetails, onClose }: Props = $props();

  const node = $derived(nodesById().get(nodeId));
  const giant = $derived(GAS_GIANT_ORBITS.find((entry) => entry.id === nodeId));
  const deed = $derived(node?.deed);
  const held = $derived(deeds[nodeId]);
  const groupId = $derived(deed?.group ?? giant?.id);
  const groupColorCss = $derived(groupColor(groupId));
  const flavor = $derived(DEED_FLAVOR[nodeId]?.text ?? "");

  const ownerLabel = $derived.by(() => {
    const ownerId = held?.owner_id;
    if (!ownerId) return "Unowned";
    return playerDisplayName(ownerId, players);
  });

  const tierIndex = $derived(currentTierIndex(deeds, nodeId));
  const heroRent = $derived(visitorRent(deeds, nodeId));
  const heroFuel = $derived(visitorFuelPrice(deeds, nodeId));

  const compactRentIfBought = $derived(
    buyerId ? (rentIfPurchased(deeds, nodeId, buyerId) ?? heroRent) : heroRent,
  );
  const compactPrice = $derived(
    (deed?.price ?? 0) + (held?.has_station ? board.rules.stationPrice : 0),
  );

  const members = $derived(groupId ? groupMemberNodeIds(groupId) : []);
  const headTitle = $derived(
    node ? nodeLabel(node.id) : (giant?.name ?? nodeId),
  );
  const headSub = $derived(
    deed
      ? `${formatNumber(deed.price)} ${CURRENCY_NAME} · ${ownerLabel === "Unowned" ? "Unowned" : `Owned by ${ownerLabel}`}`
      : "Not for sale",
  );
  const stationIncome = $derived(
    node?.kind === "station" ? stationLandingIncome(nodeId) : null,
  );
  const depotPrice = $derived(
    node?.kind === "station" ? board.rules.stationPrice : null,
  );
  const infoNote = $derived.by(() => {
    if (node?.kind === "space")
      return "Open space. Ships can stop here but nothing happens.";
    if (node?.kind === "well_orbit")
      return "Transit only; ships can't stop here. If a move would end here, the ship continues orbiting instead.";
    if (node?.kind === "well_pull")
      return "Transit only; ships can't stop here. If a move would end here, the ship lands on the preceding planet instead.";
    if (node?.kind === "space_bar")
      return `When starting your turn here you draw a ${FLARE_DECK_NAME} card instead of rolling to move.`;
    return "";
  });
  const incomeLabel = $derived.by(() => {
    if (!stationIncome) return "";
    if (stationIncome.type === "credits") {
      return `${formatNumber(stationIncome.amount)}`;
    }
    const count = stationIncome.amount;
    return count === 1
      ? `1 ${FUEL_DEPOT_NAME}`
      : `${formatNumber(count)} ${FUEL_DEPOT_NAME_PLURAL}`;
  });

  function memberOwnerColor(memberId: string): string {
    const owner = deeds[memberId]?.owner_id;
    return owner ? playerShipColor(owner) : "rgba(109, 122, 150, 0.55)";
  }
</script>

{#snippet cardHead()}
  <header class="head" style={`--group-color: ${groupColorCss}`}>
    <span class="group-bar"></span>
    <div class="head-text">
      <h2 id="deed-card-title" class="bos-display">{headTitle}</h2>
      <p class="sub">{headSub}</p>
    </div>
    {#if onClose}
      <button
        type="button"
        class="close-btn bos-btn"
        onclick={onClose}
        aria-label="Close deed card"
      >✕</button>
    {/if}
  </header>
{/snippet}

{#snippet memberList()}
  {#if members.length > 0}
    <div class="members">
      <h3 class="bos-display">Group</h3>
      <ul>
        {#each members as memberId (memberId)}
          <li class:here={memberId === nodeId}>
            <span
              class="dot"
              style={`background: ${memberOwnerColor(memberId)}`}
              aria-hidden="true"
            ></span>
            <span class="member-name">{nodeLabel(memberId)}</span>
            {#if deeds[memberId]?.has_station}<span class="depot-tag">Depot</span>{/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
{/snippet}

{#if node && (deed || node.start || infoNote)}
  {#if compact && deed}
    <article class="deed-compact bos-panel" aria-label={`${nodeLabel(node.id)} deed summary`}>
      <div class="compact-grid bos-tabular">
        <span class="k">{CURRENCY_NAME}</span>
        <span class="v">{compactPrice}</span>
        {#if stationIncome}
          <span class="k">Income</span>
          <span class="v">{incomeLabel}</span>
        {:else}
          <span class="k">Rent</span>
          <span class="v">{compactRentIfBought}</span>
          <span class="k">Fuel</span>
          <span class="v">{heroFuel ?? "—"}</span>
        {/if}
      </div>
      {#if onDetails}
        <button type="button" class="bos-btn compact-details" onclick={onDetails}>Details</button>
      {/if}
    </article>
  {:else}
    <div class="deed-full">
      {@render cardHead()}

      {#if node.start}
        <div class="hero bos-tabular">
          <div class="hero-stat">
            <span class="hero-label">Landing income</span>
            <span class="hero-value">{board.rules.landEarthCredits}</span>
          </div>
          <div class="hero-stat">
            <span class="hero-label">{FUEL_UNIT_NAME_SINGULAR}</span>
            <span class="hero-value">{board.rules.earthFuelPrice}</span>
          </div>
        </div>
        <p class="station-deed-note">
          Passing {nodeLabel(node.id)} pays {formatNumber(board.rules.passEarthCredits)} {CURRENCY_NAME}.
        </p>
      {:else if stationIncome}
        <div class="hero bos-tabular">
          <div class="hero-stat">
            <span class="hero-label">Landing income</span>
            <span class="hero-value income-value">{incomeLabel}</span>
          </div>
          <div class="hero-stat">
            <span class="hero-label">{FUEL_DEPOT_NAME} price</span>
            <span class="hero-value">{depotPrice}</span>
          </div>
        </div>
        <p class="station-deed-note">
          No rent. If purchased and another player lands here, this income goes to the owner instead.
        </p>
      {:else if deed}
        <div class="hero bos-tabular">
          <div class="hero-stat">
            <span class="hero-label">Rent</span>
            <span class="hero-value">{heroRent}</span>
          </div>
          <div class="hero-stat">
            <span class="hero-label">{FUEL_UNIT_NAME_SINGULAR}</span>
            <span class="hero-value">{heroFuel ?? "—"}</span>
          </div>
        </div>

        <table>
          <caption>Tier rates ({CURRENCY_NAME})</caption>
          <thead>
            <tr>
              <th scope="col">Holdings</th>
              <th scope="col">Rent</th>
              {#if deed.fuel.length > 0}
                <th scope="col">{FUEL_UNIT_NAME_SINGULAR}</th>
              {/if}
            </tr>
          </thead>
          <tbody>
            {#each deed.rent ?? [] as amount, index (index)}
              <tr class:current={tierIndex === index}>
                <td>{index + 1}</td>
                <td>{formatNumber(amount)}</td>
                {#if deed.fuel.length > 0}
                  {@const fuelCell = deed.fuel[index]}
                  <td>{fuelCell === undefined ? "—" : formatNumber(fuelCell)}</td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="station-deed-note">{infoNote}</p>
      {/if}

      {@render memberList()}

      {#if held?.has_station}
        <p class="station-note">A {FUEL_DEPOT_NAME} is installed here.</p>
      {/if}

      {#if flavor}
        <p class="flavor">{flavor}</p>
      {/if}

      {#if deed}
        <p class="syndicate-note">{BANK_NAME} holds unowned deeds.</p>
      {/if}
    </div>
  {/if}
{:else if giant}
  <div class="deed-full">
    {@render cardHead()}
    <p class="station-deed-note">Players cannot visit this planet, but its immense gravitational pull can trap their rockets in orbit as they visit its satellites.</p>
    {@render memberList()}
  </div>
{/if}

<style>
  .deed-compact {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.35rem 0.45rem;
    position: relative;
    font-size: 0.78rem;
    line-height: 1.2;
  }
  .compact-grid {
    display: grid;
    grid-template-columns: auto 1fr auto 1fr auto 1fr;
    gap: 0.15rem 0.35rem;
    flex: 1;
    min-width: 0;
  }
  .compact-grid .k {
    color: var(--bos-text-dim);
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .compact-grid .v {
    font-weight: 600;
    color: var(--bos-neon-cyan);
  }
  .compact-details {
    flex-shrink: 0;
    padding: 0.2rem 0.45rem;
    font-size: 0.72rem;
  }
  .deed-full {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.65rem 0.7rem 0.75rem;
    font-size: 0.84rem;
    line-height: 1.35;
  }
  .head {
    display: flex;
    gap: 0.5rem;
    align-items: stretch;
    position: sticky;
    top: 0;
    z-index: 1;
    margin: -0.65rem -0.7rem 0;
    padding: 0.5rem 0.7rem;
    border-bottom: 1px solid var(--bos-border);
    background: var(--bos-bg-panel-solid);
  }
  .head .close-btn {
    flex-shrink: 0;
    align-self: flex-start;
    min-width: 2rem;
    min-height: 2rem;
    padding: 0;
    line-height: 1;
  }
  .group-bar {
    width: 0.35rem;
    border-radius: 0.15rem;
    background: var(--group-color);
    box-shadow: 0 0 10px color-mix(in srgb, var(--group-color) 55%, transparent);
    flex-shrink: 0;
  }
  .head-text {
    min-width: 0;
    flex: 1;
  }
  h2 {
    margin: 0;
    font-size: 0.95rem;
    color: var(--bos-text);
  }
  .sub {
    margin: 0.15rem 0 0;
    color: var(--bos-text-muted);
    font-size: 0.78rem;
  }
  .income-value {
    font-size: 1rem;
    line-height: 1.25;
  }
  .station-deed-note {
    margin: 0;
    font-size: 0.75rem;
    color: var(--bos-text-muted);
  }
  .hero {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .hero-stat {
    padding: 0.45rem 0.5rem;
    border-radius: var(--bos-radius-sm);
    border: 1px solid var(--bos-border);
    background: rgba(12, 20, 36, 0.85);
    text-align: center;
  }
  .hero-label {
    display: block;
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--bos-text-dim);
  }
  .hero-value {
    display: block;
    font-size: 1.35rem;
    font-weight: 700;
    color: var(--bos-neon-cyan);
    text-shadow: 0 0 12px rgba(60, 242, 255, 0.35);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.72rem;
  }
  caption {
    text-align: left;
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--bos-text-dim);
    margin-bottom: 0.15rem;
  }
  th,
  td {
    padding: 0.12rem 0.25rem;
    border-bottom: 1px solid rgba(60, 242, 255, 0.12);
  }
  th {
    font-weight: 600;
    color: var(--bos-text-muted);
    text-align: left;
  }
  tr.current td {
    background: rgba(60, 242, 255, 0.12);
    color: var(--bos-neon-cyan);
    font-weight: 600;
  }
  .members h3 {
    margin: 0 0 0.2rem;
    font-size: 0.68rem;
    color: var(--bos-text-muted);
  }
  .members ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }
  .members li {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.76rem;
  }
  .members li.here .member-name {
    font-weight: 700;
    color: var(--bos-text);
  }
  .dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    flex-shrink: 0;
    border: 1px solid rgba(0, 0, 0, 0.35);
  }
  .depot-tag {
    font-size: 0.62rem;
    text-transform: uppercase;
    color: var(--bos-accent);
  }
  .station-note {
    margin: 0;
    font-size: 0.75rem;
    color: var(--bos-accent);
  }
  .flavor {
    margin: 0;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
    border-left: 2px solid var(--bos-border);
    padding-left: 0.45rem;
  }
  .syndicate-note {
    margin: 0;
    font-size: 0.68rem;
    color: var(--bos-text-dim);
  }
</style>