<script lang="ts">
  import type { PublicState } from "../api";
  import type { HowToSectionId } from "../howto/howToSections";
  import { CURRENCY_NAME } from "../config";
  import type { TakeoverPending } from "../pending";
  import { playerDisplayName } from "../players/playerNames";
  import { nodeLabel } from "../board/nodeNames";
  import { canTakeover } from "./actions";
  import { formatNumber } from "../format";
  import type { ActionHelpLine } from "./actionPanelHelp";
  import ActionHelpNote from "./ActionHelpNote.svelte";

  interface Props {
    pending: TakeoverPending | null;
    gameState: PublicState;
    credits: number;
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let { pending, gameState, credits, actionHelp, onOpenHowTo, act }: Props = $props();

  const takeoverRule = $derived(canTakeover(credits, pending?.price));
</script>

<ActionHelpNote {actionHelp} {onOpenHowTo} />
{#if pending}
  <p>
    Takeover offer: {nodeLabel(pending.node_id)} for {formatNumber(pending.price)} {CURRENCY_NAME}
    from {playerDisplayName(pending.owner_id, gameState.players)} (instead of rent).
  </p>
  <div class="row">
    <button type="button" disabled={!takeoverRule.ok} onclick={() => act("accept_takeover")}>
      Accept takeover
    </button>
    <button type="button" onclick={() => act("decline_takeover")}>Decline (pay rent)</button>
  </div>
{/if}
