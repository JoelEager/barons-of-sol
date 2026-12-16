<script lang="ts">
  import type { HowToSectionId } from "../howto/howToSections";
  import type { ActionHelpLine } from "./actionPanelHelp";
  import ActionHelpNote from "./ActionHelpNote.svelte";

  interface Props {
    actionHelp: ActionHelpLine | null;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let { actionHelp, onOpenHowTo, act }: Props = $props();
</script>

<ActionHelpNote {actionHelp} {onOpenHowTo} />
<p>You lost.</p>
<button type="button" onclick={() => act("resolve_stranded")}>Resolve stranding</button>
