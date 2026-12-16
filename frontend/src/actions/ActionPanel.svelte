<script lang="ts">
  import type { PublicState } from "../api";
  import type { HowToSectionId } from "../howto/howToSections";
  import { playerDisplayName } from "../players/playerNames";
  import TradeSheet from "../trade/TradeSheet.svelte";
  import { parseTradeOffer } from "../trade/tradeModel";
  import ActionHelpNote from "./ActionHelpNote.svelte";
  import { primaryActionHelp } from "./actionPanelHelp";
  import BuyDeedPanel from "./BuyDeedPanel.svelte";
  import ChooseMovePanel from "./ChooseMovePanel.svelte";
  import DebtPanel from "./DebtPanel.svelte";
  import FlarePanel from "./FlarePanel.svelte";
  import FreeActionPanel from "./FreeActionPanel.svelte";
  import StrandedPanel from "./StrandedPanel.svelte";
  import TakeoverPanel from "./TakeoverPanel.svelte";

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

  let dismissedTradeKey = $state("");
  let tradeOpen = $state(false);
  let tradeIntent = $state<"compose" | "respond" | "counter">("compose");

  const pending = $derived(gameState.pending ?? null);
  const me = $derived(gameState.players.find((player) => player.id === playerId) ?? null);
  const supply = $derived(gameState.station_supply ?? 0);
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
  const buyPending = $derived(pending?.kind === "buy" ? pending : null);
  const takeoverPending = $derived(pending?.kind === "takeover" ? pending : null);
  const debtPending = $derived(pending?.kind === "debt" ? pending : null);
  const choosePending = $derived(pending?.kind === "choose_move" ? pending : null);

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
</script>

<div class="action-panel">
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
    <ActionHelpNote {actionHelp} {onOpenHowTo} />
  {:else if gameState.phase === "pre_roll" || gameState.phase === "post_roll"}
    <FreeActionPanel
      {gameState}
      {playerId}
      {myTurn}
      {hasToken}
      {pickDice}
      {act}
      {actionHelp}
      {onOpenHowTo}
      onTrade={() => showTrade("compose")}
    />
  {:else if gameState.phase === "choose_move"}
    <ChooseMovePanel pending={choosePending} {gameState} {playerId} {act} />
  {:else if gameState.phase === "buy"}
    <BuyDeedPanel
      pending={buyPending}
      {gameState}
      {playerId}
      credits={me?.credits ?? 0}
      {actionHelp}
      {onOpenHowTo}
      {act}
      {onOpenDeed}
    />
  {:else if gameState.phase === "takeover"}
    <TakeoverPanel
      pending={takeoverPending}
      {gameState}
      credits={me?.credits ?? 0}
      {actionHelp}
      {onOpenHowTo}
      {act}
    />
  {:else if gameState.phase === "debt"}
    <DebtPanel
      pending={debtPending}
      {gameState}
      {playerId}
      {myTurn}
      {actionHelp}
      {onOpenHowTo}
      {act}
      onTrade={() => showTrade("compose")}
    />
  {:else if gameState.phase === "stranded"}
    <StrandedPanel {actionHelp} {onOpenHowTo} {act} />
  {:else if gameState.phase === "solar_flare" || gameState.phase === "flare_multiplier" || gameState.phase === "choose_flare_deed"}
    <FlarePanel phase={gameState.phase} {pending} {gameState} {playerId} {pickDice} {act} />
  {:else}
    <p>Phase <code>{gameState.phase}</code> — no actions mapped.</p>
  {/if}
</div>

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
  .action-panel :global(.row) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: end;
    margin-top: 0.5rem;
  }
  .action-panel :global(.row.tight) {
    gap: 0.35rem 0.5rem;
    margin-top: 0.35rem;
  }
  .action-panel :global(.refuel-group) {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }
  .action-panel :global(.sub) {
    margin-top: 0.75rem;
  }
  .action-panel :global(.label) {
    margin: 0.35rem 0 0;
    font-size: 0.82rem;
    font-weight: 600;
  }
  .action-panel :global(.action-help) {
    margin: 0.45rem 0;
    font-size: 0.8rem;
    color: var(--bos-text-muted);
    line-height: 1.35;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem 0.5rem;
  }
  .action-panel :global(.details-link) {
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
  .action-panel :global(.details-link:focus-visible) {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .action-panel :global(select),
  .action-panel :global(button) {
    font: inherit;
    padding: 0.35rem 0.5rem;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    min-height: 2.5rem;
  }
  .action-panel :global(button.compact),
  .action-panel :global(select) {
    min-height: 2.1rem;
    padding: 0.25rem 0.45rem;
    font-size: 0.88rem;
  }
  .action-panel :global(select) {
    color-scheme: dark;
  }
  .action-panel :global(button:focus-visible),
  .action-panel :global(select:focus-visible) {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .action-panel :global(.dest-hint) {
    display: block;
    font-size: 0.78rem;
    font-weight: 400;
    opacity: 0.75;
  }
  .action-panel :global(.roll-btn) {
    background: linear-gradient(180deg, #ff8a4a 0%, var(--bos-accent) 100%);
    border-color: var(--bos-border-strong);
    color: #0b1020;
    font-weight: 700;
  }
</style>
