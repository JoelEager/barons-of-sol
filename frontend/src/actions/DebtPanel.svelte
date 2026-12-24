<script lang="ts">
  import type { PublicState } from "../api";
  import type { HowToSectionId } from "../howto/howToSections";
  import { nodeLabel } from "../board/nodeNames";
  import { CURRENCY_NAME, FUEL_DEPOT_NAME } from "../config";
  import type { DebtPending } from "../pending";
  import { playerDisplayName } from "../players/playerNames";
  import { findPlayer } from "../players/playerRows";
  import { formatNumber } from "../format";
  import {
    canDeclareBankruptcy,
    canSellDeed,
    canSellTokens,
    NO_AFFORDANCE,
    liquidationValue,
    sellDeedOptions,
  } from "./actions";
  import SellDeedControl from "./SellDeedControl.svelte";
  import type { ActionHelpLine } from "./actionPanelHelp";
  import ActionHelpNote from "./ActionHelpNote.svelte";

  interface Props {
    pending: DebtPending | null;
    gameState: PublicState;
    playerId: string;
    myTurn: boolean;
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    onTrade: () => void;
  }

  let {
    pending,
    gameState,
    playerId,
    myTurn,
    actionHelp,
    onOpenHowTo,
    act,
    onTrade,
  }: Props = $props();

  let sellDeedNode = $state("");

  const me = $derived(findPlayer(gameState.players, playerId));
  const sellTokensRule = $derived(
    me ? canSellTokens(gameState.phase, me) : NO_AFFORDANCE,
  );
  const sellDeedRule = $derived(canSellDeed(gameState.phase));
  const bankruptcyRule = $derived(
    me
      ? canDeclareBankruptcy(me, gameState.deeds, pending?.amount)
      : NO_AFFORDANCE,
  );
  const sellOptions = $derived(sellDeedOptions(playerId, gameState.deeds));
  const bankruptcyNote = $derived.by(() => {
    if (!me || !pending) return "";
    const total = liquidationValue(me, gameState.deeds);
    if (bankruptcyRule.ok) {
      return `Credits and assets total ${formatNumber(total)} ${CURRENCY_NAME}. Declare bankruptcy or trade with other players to get a better price.`;
    }
    return `Credits and assets total ${formatNumber(total)} ${CURRENCY_NAME}. Sell assets or trade to cover the deficit.`;
  });
</script>

<ActionHelpNote {actionHelp} {onOpenHowTo} />
{#if pending}
  <p>
    Debt: {formatNumber(pending.amount)} {CURRENCY_NAME} to {playerDisplayName(pending.creditor_id, gameState.players)}
    after landing on {nodeLabel(pending.node_id)}.
  </p>
{/if}
<div class="row">
  <button
    type="button"
    disabled={!sellTokensRule.ok}
    onclick={() => act("sell_tokens", { count: 1 })}
  >Sell 1 {FUEL_DEPOT_NAME}</button>
  {#if myTurn}
    <button type="button" onclick={onTrade}>Trade</button>
  {/if}
</div>
{#if sellOptions.length > 0}
  <div class="sub"></div>
  <div class="row">
    <SellDeedControl
      options={sellOptions}
      enabled={sellDeedRule.ok}
      placeholder="Pick deed to sell"
      buttonLabel="Sell deed"
      bind:value={sellDeedNode}
      {act}
    />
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
