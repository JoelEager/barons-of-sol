<script lang="ts">
  import type { PublicState } from "../api";
  import type { HowToSectionId } from "../howto/howToSections";
  import { BANK_NAME, FUEL_DEPOT_NAME, FUEL_UNIT_NAME } from "../config";
  import {
    canBuyStationTokens,
    canEndTurn,
    canRefuel,
    canRoll,
    canSellDeed,
    canSellTokens,
    clampPelletCount,
    deedSaleValue,
    fusionPelletPrice,
    isOnSpaceBar,
    nodeLabel,
    ownedDeedIds,
    pelletOptions,
    pelletsToFillTank,
    placeStationTargets,
    type Affordance,
  } from "./actions";
  import type { ActionHelpLine } from "./actionPanelHelp";
  import ActionHelpNote from "./ActionHelpNote.svelte";

  interface Props {
    gameState: PublicState;
    playerId: string;
    myTurn: boolean;
    hasToken: boolean;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
    onTrade: () => void;
  }

  let {
    gameState,
    playerId,
    myTurn,
    hasToken,
    pickDice,
    act,
    actionHelp,
    onOpenHowTo,
    onTrade,
  }: Props = $props();

  let placeNode = $state("");
  let sellDeedNode = $state("");
  let pelletCount = $state(1);

  const me = $derived(gameState.players.find((player) => player.id === playerId) ?? null);
  const supply = $derived(gameState.station_supply ?? 0);
  const buyTokens = $derived(
    me ? canBuyStationTokens(me, supply) : ({ ok: false, reason: "—" } as Affordance),
  );
  const refuelBase = $derived(
    me ? canRefuel(me, gameState.deeds) : ({ ok: false, reason: "—" } as Affordance),
  );
  const refuelRule = $derived(
    me ? canRefuel(me, gameState.deeds, pelletCount) : ({ ok: false, reason: "—" } as Affordance),
  );
  const pelletPrice = $derived(me ? fusionPelletPrice(me, gameState.deeds) : null);
  const pelletChoices = $derived(me ? pelletOptions(me, gameState.deeds) : []);
  const refuelLabel = $derived(
    pelletPrice === null ? "Buy" : `Buy (${pelletCount * pelletPrice} Cr)`,
  );
  const fillPellets = $derived(me ? pelletsToFillTank(me) : 0);
  const fillRule = $derived(
    me ? canRefuel(me, gameState.deeds, fillPellets) : ({ ok: false, reason: "—" } as Affordance),
  );
  const myNodeId = $derived(me?.node_id ?? "");
  const endTurnRule = $derived(canEndTurn(gameState.phase, hasToken));
  const sellTokensRule = $derived(
    me ? canSellTokens(gameState.phase, me) : ({ ok: false, reason: "—" } as Affordance),
  );
  const sellDeedRule = $derived(canSellDeed(gameState.phase));
  const rollRule = $derived(
    me
      ? canRoll(gameState.phase, me, gameState.deeds, hasToken)
      : ({ ok: false, reason: "—" } as Affordance),
  );
  const placeTargets = $derived(me && myTurn ? placeStationTargets(playerId, gameState.deeds) : []);
  const myDeeds = $derived(ownedDeedIds(playerId, gameState.deeds));
  const sellDeedOptions = $derived(
    myDeeds.map((nodeId) => {
      const value = deedSaleValue(nodeId, gameState.deeds);
      return {
        nodeId,
        label: value === null ? nodeLabel(nodeId) : `${nodeLabel(nodeId)} (+${value} Cr)`,
      };
    }),
  );

  $effect(() => {
    playerId;
    myNodeId;
    pelletCount = 1;
  });
  $effect(() => {
    if (me) pelletCount = clampPelletCount(pelletCount, me, gameState.deeds);
  });
  $effect(() => {
    const here = me?.node_id ?? "";
    if (!placeTargets.includes(placeNode)) {
      placeNode = placeTargets.includes(here) ? here : "";
    }
  });
</script>

<div class="row">
  <button
    type="button"
    class="roll-btn"
    disabled={!rollRule.ok}
    onclick={() => {
      const dice = pickDice();
      void act("roll", dice ? { dice } : {});
    }}>{me && isOnSpaceBar(me) ? "Draw Solar Flare" : "Roll"}</button>
  <button type="button" disabled={!endTurnRule.ok} onclick={() => act("end_turn")}>End turn</button>
  {#if myTurn}
    <button type="button" onclick={onTrade}>Trade</button>
  {/if}
</div>
<div class="sub"></div>
<div class="row tight">
  <span class="refuel-group">
    <select
      aria-label="Number of {FUEL_UNIT_NAME} to buy"
      disabled={pelletChoices.length === 0 || !refuelBase.ok}
      bind:value={() => pelletCount, (value) => (pelletCount = Number(value))}
    >
      {#each pelletChoices as option (option.count)}
        <option value={option.count} disabled={option.disabled}>{option.label}</option>
      {/each}
    </select>
    <button
      type="button"
      class="compact"
      disabled={!refuelRule.ok}
      onclick={() => {
        void act("refuel", { pellets: pelletCount });
        pelletCount = 1;
      }}
    >{refuelLabel}</button>
  </span>
  <button
    type="button"
    class="compact"
    disabled={!fillRule.ok}
    onclick={() => act("refuel", { pellets: fillPellets })}
  >Fill Tank{pelletPrice !== null && fillPellets > 0 ? ` (${fillPellets * pelletPrice} Cr)` : ""}</button>
</div>
<ActionHelpNote {actionHelp} {onOpenHowTo} />
<div class="row tight">
  <button
    type="button"
    class="compact"
    disabled={!buyTokens.ok}
    onclick={() => act("buy_stations", { count: 1 })}
  >Buy {FUEL_DEPOT_NAME}</button>
  <button
    type="button"
    class="compact"
    disabled={!sellTokensRule.ok}
    onclick={() => act("sell_tokens", { count: 1 })}
  >Sell {FUEL_DEPOT_NAME}</button>
</div>
{#if me && me.unplaced_stations >= 1}
  <p class="label">Place a {FUEL_DEPOT_NAME}:</p>
  <div class="row tight">
    <select bind:value={placeNode}>
      <option value="">Pick body</option>
      {#each placeTargets as nodeId (nodeId)}
        <option value={nodeId}>{nodeLabel(nodeId)}</option>
      {/each}
    </select>
    <button
      type="button"
      class="compact"
      disabled={!placeNode}
      onclick={() => act("place_station", { node_id: placeNode })}
    >Place</button>
  </div>
{/if}
{#if myDeeds.length > 0}
  <p class="label">Sell deed to {BANK_NAME}:</p>
  <div class="row tight">
    <select bind:value={sellDeedNode}>
      <option value="">Pick deed</option>
      {#each sellDeedOptions as option (option.nodeId)}
        <option value={option.nodeId}>{option.label}</option>
      {/each}
    </select>
    <button
      type="button"
      class="compact"
      disabled={!sellDeedNode || !sellDeedRule.ok}
      onclick={() => act("sell_deed", { node_id: sellDeedNode })}
    >Sell</button>
  </div>
{/if}
