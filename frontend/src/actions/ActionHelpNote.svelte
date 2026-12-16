<script lang="ts">
  import type { HowToSectionId } from "../howto/howToSections";
  import type { ActionHelpLine } from "./actionPanelHelp";

  interface Props {
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
  }

  let { actionHelp, onOpenHowTo }: Props = $props();
</script>

{#if actionHelp}
  {@const help = actionHelp}
  {@const openHowTo = onOpenHowTo}
  <p class="action-help" role="status">
    <span>{help.reason}</span>
    {#if openHowTo}
      <button type="button" class="details-link" onclick={() => openHowTo(help.rule)}>Details</button>
    {/if}
  </p>
{/if}
