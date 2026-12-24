<script lang="ts">
  import type { SellDeedOption } from "./actions";

  interface Props {
    options: SellDeedOption[];
    enabled: boolean;
    placeholder: string;
    buttonLabel: string;
    compact?: boolean;
    value?: string;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let {
    options,
    enabled,
    placeholder,
    buttonLabel,
    compact = false,
    value = $bindable(""),
    act,
  }: Props = $props();
</script>

<select bind:value>
  <option value="">{placeholder}</option>
  {#each options as option (option.nodeId)}
    <option value={option.nodeId}>{option.label}</option>
  {/each}
</select>
<button
  type="button"
  class:compact
  disabled={!value || !enabled}
  onclick={() => act("sell_deed", { node_id: value })}
>{buttonLabel}</button>
