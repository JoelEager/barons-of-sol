<script lang="ts">
  import type { Pending, PublicState } from "../api";
  import {
    canBuyDeed,
    canBuyStationTokens,
    canEndTurn,
    canRefuel,
    canSellDeed,
    canRoll,
    canSellTokens,
    canTakeover,
    fusionPelletPrice,
    nodeLabel,
    ownedDeedIds,
    pelletsToFillTank,
    placeStationTargets,
    stealTargets,
    unownedDeedIds,
    type Affordance,
  } from "./actions";
  import { primaryActionHelp } from "./actionPanelHelp";
  import type { HowToSectionId } from "../howto/howToSections";
  import { playerDisplayName } from "../players/playerNames";
  import {
    BANK_NAME,
    CURRENCY_NAME,
    FLARE_CARDS,
    FUEL_DEPOT_NAME,
    FUEL_DEPOT_NAME_PLURAL,
    FUEL_UNIT_NAME_SINGULAR,
  } from "../config";
  import DeedCard from "../deeds/DeedCard.svelte";
  import FlareCard from "./FlareCard.svelte";

  interface Props {
    gameState: PublicState;
    playerId: string;
    myTurn: boolean;
    currentPlayerId?: string;
    hasToken: boolean;
    showDiceInputs: boolean;
    dieA: number;
    dieB: number;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    onOpenDeed?: (nodeId: string) => void;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
  }

  let {
    gameState,
    playerId,
    myTurn,
    currentPlayerId = "",
    hasToken,
    showDiceInputs,
    dieA = $bindable(),
    dieB = $bindable(),
    pickDice,
    act,
    onOpenDeed,
    onOpenHowTo,
  }: Props = $props();

  let destination = $state("");
  let placeNode = $state("");
  let sellDeedNode = $state("");
  let deedPickNode = $state("");
  let moreActionsOpen = $state(false);

  const pending = $derived((gameState.pending ?? null) as Pending | null);
  const me = $derived(gameState.players.find((p) => p.id === playerId) ?? null);
  const supply = $derived(gameState.station_supply ?? 0);

  const chooseDestinations = $derived(
    pending?.kind === "choose_move" && Array.isArray(pending.destinations)
      ? (pending.destinations as string[])
      : [],
  );

  const buyTokens = $derived(
    me ? canBuyStationTokens(me, supply) : ({ ok: false, reason: "—" } as Affordance),
  );
  const refuelRule = $derived(
    me ? canRefuel(me, gameState.deeds) : ({ ok: false, reason: "—" } as Affordance),
  );
  const pelletPrice = $derived(me ? fusionPelletPrice(me, gameState.deeds) : null);
  const fillPellets = $derived(me ? pelletsToFillTank(me) : 0);
  const fillRule = $derived(
    me ? canRefuel(me, gameState.deeds, fillPellets) : ({ ok: false, reason: "—" } as Affordance),
  );
  const buyDeedRule = $derived(
    pending?.kind === "buy"
      ? canBuyDeed(me?.credits ?? 0, pending.price)
      : ({ ok: false, reason: "No deed is on offer" } as Affordance),
  );
  const takeoverRule = $derived(
    pending?.kind === "takeover"
      ? canTakeover(me?.credits ?? 0, pending.price)
      : ({ ok: false, reason: "No takeover is on offer" } as Affordance),
  );
  const endTurnRule = $derived(canEndTurn(gameState.phase, myTurn, hasToken));
  const sellTokensRule = $derived(
    me ? canSellTokens(gameState.phase, me) : ({ ok: false, reason: "—" } as Affordance),
  );
  const sellDeedRule = $derived(
    me ? canSellDeed(gameState.phase, me) : ({ ok: false, reason: "—" } as Affordance),
  );
  const rollRule = $derived(
    me
      ? canRoll(gameState.phase, me, gameState.deeds, { myTurn, hasToken })
      : ({ ok: false, reason: "—" } as Affordance),
  );

  const placeTargets = $derived(
    me && myTurn ? placeStationTargets(playerId, gameState.deeds) : [],
  );
  const myDeeds = $derived(ownedDeedIds(playerId, gameState.deeds));
  const stealList = $derived(stealTargets(playerId, gameState.deeds));
  const claimable = $derived(unownedDeedIds(gameState.deeds));

  const actionHelp = $derived(
    primaryActionHelp({
      phase: gameState.phase,
      pending,
      me,
      myTurn,
      hasToken,
      deeds: gameState.deeds,
      stationSupply: supply,
    }),
  );

  const activePlayerId = $derived(currentPlayerId || gameState.currentPlayerId);
  const currentSeatName = $derived(
    playerDisplayName(activePlayerId, gameState.players),
  );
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
      {#if actionHelp.rule && onOpenHowTo}
        <button
          type="button"
          class="details-link"
          onclick={() => onOpenHowTo(actionHelp.rule)}
        >Details</button>
      {/if}
    </p>
  {/if}
{/snippet}

{#if gameState.players.find((player) => player.id === activePlayerId)?.is_ai}
  <p>AI is taking this turn.</p>
{:else if !myTurn}
  <p>Waiting for {currentSeatName}.</p>
{:else if gameState.phase === "pre_roll" || gameState.phase === "post_roll"}
  <div class="row">
    {#if showDiceInputs}
      <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
      <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
    {/if}
    <button
      type="button"
      class="roll-btn"
      disabled={!rollRule.ok}
      onclick={() => {
        const dice = pickDice();
        void act("roll", dice ? { dice } : {});
      }}>Roll</button>
    <button
      type="button"
      disabled={!endTurnRule.ok}
      onclick={() => act("end_turn")}
    >End turn</button>
  </div>
  <div class="sub"></div>
  <div class="row tight">
    <button
      type="button"
      class="compact"
      disabled={!refuelRule.ok}
      onclick={() => act("refuel", { pellets: 1 })}
    >Buy 1 {FUEL_UNIT_NAME_SINGULAR}{pelletPrice !== null && fillPellets > 0 ? ` (${pelletPrice} Cr)` : ""}</button>
    <button
      type="button"
      class="compact"
      disabled={!fillRule.ok}
      onclick={() => act("refuel", { pellets: fillPellets })}
    >Fill Tank{pelletPrice !== null && fillPellets > 0 ? ` (${fillPellets * pelletPrice} Cr)` : ""}</button>
    <button
      type="button"
      class="compact"
      disabled={!buyTokens.ok}
      onclick={() => act("buy_stations", { count: 1 })}
    >+1 {FUEL_DEPOT_NAME}</button>
  </div>
  {@render actionHelpLine()}
  <details class="more-actions" bind:open={moreActionsOpen}>
    <summary><span class="chevron" aria-hidden="true">{moreActionsOpen ? "▾" : "▸"}</span> More actions</summary>
    <div class="row tight">
      <button
        type="button"
        class="compact"
        disabled={!sellTokensRule.ok}
        onclick={() => act("sell_tokens", { count: 1 })}
      >Sell 1 {FUEL_DEPOT_NAME}</button>
    </div>
    {#if me && me.unplaced_stations >= 1}
      <p class="label">Place a {FUEL_DEPOT_NAME}:</p>
      <div class="row tight">
        <select bind:value={placeNode}>
          <option value="">Pick body</option>
          {#each placeTargets as nodeId}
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
          {#each myDeeds as nodeId}
            <option value={nodeId}>{nodeLabel(nodeId)}</option>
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
  </details>
{:else if gameState.phase === "choose_move"}
  <p class="label">Click a highlighted space on the board to land.</p>
  <details class="fallback">
    <summary>Or pick from list</summary>
    <div class="row">
      <select bind:value={destination}>
        <option value="">Pick landing</option>
        {#each chooseDestinations as dest}
          <option value={dest}>{nodeLabel(dest)}</option>
        {/each}
      </select>
      <button
        type="button"
        disabled={!destination}
        onclick={() => act("choose_destination", { destination_id: destination })}
      >Land</button>
    </div>
  </details>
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
      from {pending.owner_id as string} (instead of rent).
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
      Debt: {(pending.amount as number) ?? 0} {CURRENCY_NAME} to {pending.creditor_id as string}
      after landing on {nodeLabel((pending.node_id as string) ?? "")}.
    </p>
  {/if}
  <div class="row">
    <button
      type="button"
      disabled={!sellTokensRule.ok}
      onclick={() => act("sell_tokens", { count: 1 })}
    >Sell 1 {FUEL_DEPOT_NAME} to {BANK_NAME}</button>
  </div>
  {#if myDeeds.length > 0}
    <div class="sub"></div>
    <div class="row">
      <select bind:value={sellDeedNode}>
        <option value="">Pick deed to sell</option>
        {#each myDeeds as nodeId}
          <option value={nodeId}>{nodeLabel(nodeId)}</option>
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
    <button type="button" onclick={() => act("declare_bankruptcy")}>Declare bankruptcy</button>
  </div>
{:else if gameState.phase === "stranded"}
  {@render actionHelpLine()}
  <p>Ship stranded — remove from play.</p>
  <button type="button" onclick={() => act("resolve_stranded")}>Resolve stranding</button>
{:else if gameState.phase === "solar_flare"}
  <FlareCard cardId={flareCardId} />
  <div class="row">
    <button type="button" onclick={() => act("play_solar_flare")}>Continue</button>
  </div>
{:else if gameState.phase === "flare_multiplier"}
  <FlareCard cardId={flareCardId} />
  <div class="row">
    {#if showDiceInputs}
      <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
      <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
    {/if}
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
        {#each deedPick.options as option}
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
{:else if gameState.phase === "game_over"}
  <p>Game over.</p>
{:else}
  <p>Phase <code>{gameState.phase}</code> — no actions mapped.</p>
{/if}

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
  .sub {
    margin-top: 0.75rem;
  }
  .more-actions {
    margin-top: 0.35rem;
    font-size: 0.82rem;
  }
  .more-actions summary {
    cursor: pointer;
    color: var(--bos-neon-cyan);
    font-weight: 600;
    list-style: none;
  }
  .more-actions summary::-webkit-details-marker {
    display: none;
  }
  .more-actions .chevron {
    display: inline-block;
    line-height: 1;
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
    padding: 0 0.25rem;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 0.12em;
    min-height: 0;
  }
  .details-link:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .fallback {
    margin-top: 0.5rem;
    font-size: 0.85rem;
  }
  .fallback summary {
    cursor: pointer;
    color: #475467;
  }
  label {
    display: flex;
    flex-direction: column;
    font-size: 0.85rem;
    gap: 0.15rem;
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
  .roll-btn {
    background: linear-gradient(180deg, #ff8a4a 0%, var(--bos-accent) 100%);
    border-color: var(--bos-border-strong);
    color: #0b1020;
    font-weight: 700;
  }
</style>