<script lang="ts">
  import type { Pending, PublicState } from "../api";
  import {
    canBuyDeed,
    canBuyStationTokens,
    canDeclareBankruptcy,
    canEndTurn,
    canRefuel,
    canSellDeed,
    canRoll,
    canSellTokens,
    canTakeover,
    clampPelletCount,
    deedSaleValue,
    fusionPelletPrice,
    isOnSpaceBar,
    landingOptions,
    liquidationValue,
    nodeLabel,
    ownedDeedIds,
    pelletOptions,
    pelletsToFillTank,
    placeStationTargets,
    stealTargets,
    unownedDeedIds,
    type Affordance,
  } from "./actions";
  import { primaryActionHelp } from "./actionPanelHelp";
  import type { HowToSectionId } from "../howto/howToSections";
  import TradeSheet from "../trade/TradeSheet.svelte";
  import { parseTradeOffer } from "../trade/tradeModel";
  import { playerDisplayName } from "../players/playerNames";
  import {
    BANK_NAME,
    CURRENCY_NAME,
    FLARE_CARDS,
    FUEL_DEPOT_NAME,
    FUEL_UNIT_NAME,
  } from "../config";
  import DeedCard from "../deeds/DeedCard.svelte";
  import FlareCard from "./FlareCard.svelte";

  interface Props {
    gameState: PublicState;
    playerId: string;
    myTurn: boolean;
    /** Acting seat, which during a trade may not be the turn owner. */
    myMove?: boolean;
    hasToken: boolean;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    onOpenDeed?: (nodeId: string) => void;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
  }

  let {
    gameState,
    playerId,
    myTurn,
    myMove,
    hasToken,
    pickDice,
    act,
    onOpenDeed,
    onOpenHowTo,
  }: Props = $props();

  let placeNode = $state("");
  let sellDeedNode = $state("");
  let deedPickNode = $state("");
  let dismissedTradeKey = $state("");
  let tradeOpen = $state(false);
  let tradeIntent = $state<"compose" | "respond" | "counter">("compose");

  const pending = $derived((gameState.pending ?? null) as Pending | null);
  const me = $derived(gameState.players.find((p) => p.id === playerId) ?? null);
  const supply = $derived(gameState.station_supply ?? 0);

  const chooseDestinations = $derived(
    pending?.kind === "choose_move" && Array.isArray(pending.destinations)
      ? (pending.destinations as string[])
      : [],
  );
  const landings = $derived(
    landingOptions(chooseDestinations, gameState.deeds, playerId),
  );

  const buyTokens = $derived(
    me ? canBuyStationTokens(me, supply) : ({ ok: false, reason: "—" } as Affordance),
  );
  let pelletCount = $state(1);
  const refuelBase = $derived(
    me ? canRefuel(me, gameState.deeds) : ({ ok: false, reason: "—" } as Affordance),
  );
  const refuelRule = $derived(
    me ? canRefuel(me, gameState.deeds, pelletCount) : ({ ok: false, reason: "—" } as Affordance),
  );
  const pelletPrice = $derived(me ? fusionPelletPrice(me, gameState.deeds) : null);
  const pelletChoices = $derived(me ? pelletOptions(me, gameState.deeds) : []);
  const refuelLabel = $derived(
    pelletPrice === null
      ? "Buy"
      : `Buy (${pelletCount * pelletPrice} Cr)`,
  );
  const fillPellets = $derived(me ? pelletsToFillTank(me) : 0);
  const fillRule = $derived(
    me ? canRefuel(me, gameState.deeds, fillPellets) : ({ ok: false, reason: "—" } as Affordance),
  );
  const myNodeId = $derived(me?.node_id ?? "");
  $effect(() => {
    playerId;
    myNodeId;
    pelletCount = 1;
  });
  $effect(() => {
    if (me) pelletCount = clampPelletCount(pelletCount, me, gameState.deeds);
  });
  const buyDeedRule = $derived(canBuyDeed(me?.credits ?? 0, pending?.price));
  const takeoverRule = $derived(canTakeover(me?.credits ?? 0, pending?.price));
  const endTurnRule = $derived(canEndTurn(gameState.phase, hasToken));
  const sellTokensRule = $derived(
    me ? canSellTokens(gameState.phase, me) : ({ ok: false, reason: "—" } as Affordance),
  );
  const sellDeedRule = $derived(canSellDeed(gameState.phase));
  const bankruptcyRule = $derived(
    me
      ? canDeclareBankruptcy(me, gameState.deeds, pending?.amount)
      : ({ ok: false, reason: "—" } as Affordance),
  );
  const bankruptcyNote = $derived.by(() => {
    if (!me || pending?.kind !== "debt") return "";
    const total = liquidationValue(me, gameState.deeds);
    if (bankruptcyRule.ok) {
      return `Credits and assets total ${total} ${CURRENCY_NAME}. Declare bankruptcy or trade with other players to get a better price.`;
    }
    return `Credits and assets total ${total} ${CURRENCY_NAME}. Sell assets or trade to cover the deficit.`;
  });
  const rollRule = $derived(
    me
      ? canRoll(gameState.phase, me, gameState.deeds, hasToken)
      : ({ ok: false, reason: "—" } as Affordance),
  );

  const placeTargets = $derived(
    me && myTurn ? placeStationTargets(playerId, gameState.deeds) : [],
  );
  $effect(() => {
    const here = me?.node_id ?? "";
    if (!placeTargets.includes(placeNode)) {
      placeNode = placeTargets.includes(here) ? here : "";
    }
  });
  const myDeeds = $derived(ownedDeedIds(playerId, gameState.deeds));
  const sellDeedOptions = $derived(
    myDeeds.map((nodeId) => {
      const value = deedSaleValue(nodeId, gameState.deeds);
      return {
        nodeId,
        label: value === null
          ? nodeLabel(nodeId)
          : `${nodeLabel(nodeId)} (+${value} Cr)`,
      };
    }),
  );
  const stealList = $derived(stealTargets(playerId, gameState.deeds));
  const claimable = $derived(unownedDeedIds(gameState.deeds));

  const iCanAct = $derived(myMove ?? myTurn);
  const tradeOffer = $derived(parseTradeOffer(pending));
  const tradeKey = $derived.by(() => {
    if (!tradeOffer || tradeOffer.acting_id !== playerId) return "";
    return [
      tradeOffer.counters_used,
      tradeOffer.give_deeds.join(","),
      tradeOffer.give_credits,
      tradeOffer.get_deeds.join(","),
      tradeOffer.get_credits,
    ].join("|");
  });

  const actionHelp = $derived(
    primaryActionHelp({
      phase: gameState.phase,
      pending,
      me,
      myTurn: iCanAct,
      hasToken,
      deeds: gameState.deeds,
      stationSupply: supply,
    }),
  );

  const actingId = $derived(gameState.actingPlayerId || gameState.currentPlayerId);
  const actingName = $derived(playerDisplayName(actingId, gameState.players));
  const actingIsAi = $derived(
    Boolean(gameState.players.find((player) => player.id === actingId)?.is_ai),
  );

  function showTrade(next: "compose" | "respond" | "counter") {
    tradeIntent = next;
    tradeOpen = true;
  }

  function hideTrade() {
    tradeOpen = false;
    if (tradeKey) dismissedTradeKey = tradeKey;
  }

  function finishTrade() {
    tradeOpen = false;
    tradeIntent = "compose";
    if (tradeKey) dismissedTradeKey = tradeKey;
  }

  $effect(() => {
    const offer = tradeOffer;
    const inOffer = gameState.phase === "trade_offer" && offer;
    const isActingPartner = Boolean(inOffer && offer.acting_id === playerId);

    if (!inOffer) {
      dismissedTradeKey = "";
      tradeIntent = "compose";
      tradeOpen = false;
      return;
    }

    if (!isActingPartner) {
      tradeIntent = "compose";
      tradeOpen = false;
    }
  });

  $effect(() => {
    if (!iCanAct || !tradeKey || dismissedTradeKey === tradeKey) return;
    tradeIntent = "respond";
    tradeOpen = true;
  });
  const flareCardId = $derived(
    typeof pending?.card_id === "string" ? pending.card_id : undefined,
  );

  interface DeedPick {
    prompt: string;
    button: string;
    options: { value: string; label: string }[];
  }

  const deedPick = $derived.by((): DeedPick | null => {
    const card = flareCardId ? FLARE_CARDS[flareCardId] : undefined;
    if (card?.kind === "lose_syndicate") {
      return {
        prompt: `Return one of your deeds to ${BANK_NAME}.`,
        button: "Return deed",
        options: myDeeds.map((nodeId) => ({ value: nodeId, label: nodeLabel(nodeId) })),
      };
    }
    if (card?.kind === "win_syndicate") {
      return {
        prompt: "Claim an unowned deed for free.",
        button: "Claim deed",
        options: claimable.map((nodeId) => ({ value: nodeId, label: nodeLabel(nodeId) })),
      };
    }
    if (card?.kind === "win_player") {
      return {
        prompt: "Steal a deed from another player.",
        button: "Steal deed",
        options: stealList.map((row) => ({
          value: row.nodeId,
          label: `${playerDisplayName(row.victimId, gameState.players)} — ${nodeLabel(row.nodeId)}`,
        })),
      };
    }
    return null;
  });
</script>

{#snippet actionHelpLine()}
  {#if actionHelp}
    <p class="action-help" role="status">
      <span>{actionHelp.reason}</span>
      {#if onOpenHowTo}
        <button
          type="button"
          class="details-link"
          onclick={() => onOpenHowTo(actionHelp.rule)}
        >Details</button>
      {/if}
    </p>
  {/if}
{/snippet}

{#if gameState.phase === "trade_offer" && !iCanAct}
  <p>Waiting for {actingName} to respond to the trade.</p>
{:else if !iCanAct && actingIsAi}
  <p>AI is taking this turn.</p>
{:else if !iCanAct}
  <p>Waiting for {actingName}.</p>
{:else if gameState.phase === "trade_offer" && tradeOffer}
  <div class="row">
    <button type="button" onclick={() => showTrade("respond")}>Respond to trade offer</button>
  </div>
  {@render actionHelpLine()}
{:else if gameState.phase === "pre_roll" || gameState.phase === "post_roll"}
  <div class="row">
    <button
      type="button"
      class="roll-btn"
      disabled={!rollRule.ok}
      onclick={() => {
        const dice = pickDice();
        void act("roll", dice ? { dice } : {});
      }}>{me && isOnSpaceBar(me) ? "Draw Solar Flare" : "Roll"}</button>
    <button
      type="button"
      disabled={!endTurnRule.ok}
      onclick={() => act("end_turn")}
    >End turn</button>
    {#if myTurn}
      <button type="button" onclick={() => showTrade("compose")}>Trade</button>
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
  {@render actionHelpLine()}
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
{:else if gameState.phase === "choose_move"}
  {#if flareCardId}<FlareCard cardId={flareCardId} />{/if}
  <p class="label">Choose where to land.</p>
  <div class="row">
    {#each landings as dest (dest.nodeId)}
      <button
        type="button"
        onclick={() => act("choose_destination", { destination_id: dest.nodeId })}
      >
        Land at {dest.label}
        {#if dest.hint}<span class="dest-hint">{dest.hint}</span>{/if}
      </button>
    {/each}
  </div>
{:else if gameState.phase === "buy"}
  {@render actionHelpLine()}
  {#if pending?.kind === "buy" && typeof pending.node_id === "string"}
    <DeedCard
      nodeId={pending.node_id}
      deeds={gameState.deeds}
      players={gameState.players}
      compact
      buyerId={playerId}
      onDetails={onOpenDeed ? () => onOpenDeed(pending.node_id as string) : undefined}
    />
  {/if}
  <div class="row">
    <button
      type="button"
      disabled={!buyDeedRule.ok}
      onclick={() => act("buy_deed")}
    >
      Buy deed
    </button>
    <button type="button" onclick={() => act("decline_buy")}>Decline</button>
  </div>
{:else if gameState.phase === "takeover"}
  {@render actionHelpLine()}
  {#if pending?.kind === "takeover"}
    <p>
      Takeover offer: {nodeLabel(pending.node_id as string)} for {(pending.price as number) ?? 0} {CURRENCY_NAME}
      from {playerDisplayName(pending.owner_id as string, gameState.players)} (instead of rent).
    </p>
    <div class="row">
      <button
        type="button"
        disabled={!takeoverRule.ok}
        onclick={() => act("accept_takeover")}
      >Accept takeover</button>
      <button type="button" onclick={() => act("decline_takeover")}>Decline (pay rent)</button>
    </div>
  {/if}
{:else if gameState.phase === "debt"}
  {@render actionHelpLine()}
  {#if pending?.kind === "debt"}
    <p>
      Debt: {(pending.amount as number) ?? 0} {CURRENCY_NAME} to {playerDisplayName(pending.creditor_id as string, gameState.players)}
      after landing on {nodeLabel((pending.node_id as string) ?? "")}.
    </p>
  {/if}
  <div class="row">
    <button
      type="button"
      disabled={!sellTokensRule.ok}
      onclick={() => act("sell_tokens", { count: 1 })}
    >Sell 1 {FUEL_DEPOT_NAME}</button>
    {#if myTurn}
      <button type="button" onclick={() => showTrade("compose")}>Trade</button>
    {/if}
  </div>
  {#if myDeeds.length > 0}
    <div class="sub"></div>
    <div class="row">
      <select bind:value={sellDeedNode}>
        <option value="">Pick deed to sell</option>
        {#each sellDeedOptions as option (option.nodeId)}
          <option value={option.nodeId}>{option.label}</option>
        {/each}
      </select>
      <button
        type="button"
        disabled={!sellDeedNode || !sellDeedRule.ok}
        onclick={() => act("sell_deed", { node_id: sellDeedNode })}
      >Sell deed</button>
    </div>
  {/if}
  <div class="row">
    <button
      type="button"
      disabled={!bankruptcyRule.ok}
      onclick={() => act("declare_bankruptcy")}
    >Declare bankruptcy</button>
  </div>
  {#if bankruptcyNote}
    <p>{bankruptcyNote}</p>
  {/if}
{:else if gameState.phase === "stranded"}
  {@render actionHelpLine()}
  <p>You lost.</p>
  <button type="button" onclick={() => act("resolve_stranded")}>Resolve stranding</button>
{:else if gameState.phase === "solar_flare"}
  <FlareCard cardId={flareCardId} />
  <div class="row">
    <button type="button" onclick={() => act("play_solar_flare")}>Continue</button>
  </div>
{:else if gameState.phase === "flare_multiplier"}
  <FlareCard cardId={flareCardId} />
  <div class="row">
    <button
      type="button"
      onclick={() => {
        const dice = pickDice();
        void act("complete_flare_multiplier", dice ? { dice } : {});
      }}>Roll × move</button>
  </div>
{:else if gameState.phase === "choose_flare_deed"}
  <FlareCard cardId={flareCardId} />
  {#if deedPick}
    <p>{deedPick.prompt}</p>
    <div class="row">
      <select bind:value={deedPickNode}>
        <option value="">Pick deed</option>
        {#each deedPick.options as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
      <button
        type="button"
        disabled={!deedPickNode}
        onclick={() => act("choose_flare_deed", { node_id: deedPickNode })}
      >{deedPick.button}</button>
    </div>
  {/if}
{:else}
  <p>Phase <code>{gameState.phase}</code> — no actions mapped.</p>
{/if}

{#key playerId}
  <TradeSheet
    open={tradeOpen}
    intent={tradeIntent}
    {gameState}
    viewerId={playerId}
    onClose={hideTrade}
    onDone={finishTrade}
    {act}
    {onOpenDeed}
  />
{/key}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: end;
    margin-top: 0.5rem;
  }
  .row.tight {
    gap: 0.35rem 0.5rem;
    margin-top: 0.35rem;
  }
  .refuel-group {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .sub {
    margin-top: 0.75rem;
  }
  .label {
    margin: 0.35rem 0 0;
    font-size: 0.82rem;
    font-weight: 600;
  }
  .action-help {
    margin: 0.45rem 0;
    font-size: 0.8rem;
    color: var(--bos-text-muted);
    line-height: 1.35;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem 0.5rem;
  }
  .details-link {
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--bos-neon-cyan);
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 0.12em;
    min-height: 0;
  }
  .details-link:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  select,
  button {
    font: inherit;
    padding: 0.35rem 0.5rem;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    min-height: 2.5rem;
  }
  button.compact,
  select {
    min-height: 2.1rem;
    padding: 0.25rem 0.45rem;
    font-size: 0.88rem;
  }
  select {
    color-scheme: dark;
  }
  button:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .dest-hint {
    display: block;
    font-size: 0.78rem;
    font-weight: 400;
    opacity: 0.75;
  }
  .roll-btn {
    background: linear-gradient(180deg, #ff8a4a 0%, var(--bos-accent) 100%);
    border-color: var(--bos-border-strong);
    color: #0b1020;
    font-weight: 700;
  }
</style>