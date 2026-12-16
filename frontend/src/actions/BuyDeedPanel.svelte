<script lang="ts">
  import type { PublicState } from "../api";
  import type { HowToSectionId } from "../howto/howToSections";
  import type { BuyPending } from "../pending";
  import DeedCard from "../deeds/DeedCard.svelte";
  import { canBuyDeed } from "./actions";
  import type { ActionHelpLine } from "./actionPanelHelp";
  import ActionHelpNote from "./ActionHelpNote.svelte";

  interface Props {
    pending: BuyPending | null;
    gameState: PublicState;
    playerId: string;
    credits: number;
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    onOpenDeed?: (nodeId: string) => void;
  }

  let {
    pending,
    gameState,
    playerId,
    credits,
    actionHelp,
    onOpenHowTo,
    act,
    onOpenDeed,
  }: Props = $props();

  const buyDeedRule = $derived(canBuyDeed(credits, pending?.price));
</script>

<ActionHelpNote {actionHelp} {onOpenHowTo} />
{#if pending}
  {@const nodeId = pending.node_id}
  {@const openDeed = onOpenDeed}
  <DeedCard
    {nodeId}
    deeds={gameState.deeds}
    players={gameState.players}
    compact
    buyerId={playerId}
    onDetails={openDeed ? () => openDeed(nodeId) : undefined}
  />
{/if}
<div class="row">
  <button type="button" disabled={!buyDeedRule.ok} onclick={() => act("buy_deed")}>Buy deed</button>
  <button type="button" onclick={() => act("decline_buy")}>Decline</button>
</div>
