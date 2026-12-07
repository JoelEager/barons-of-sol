<script lang="ts">
  import type { ToastEntry } from "./toastModel";

  interface Props {
    entries: ToastEntry[];
  }

  let { entries }: Props = $props();
</script>

{#if entries.length > 0}
  <p class="toast" role="status">
    {#each entries as entry, index (entry.id)}
      <span class={entry.tone}>{entry.text}{index < entries.length - 1 ? "; " : ""}</span>
    {/each}
  </p>
{/if}

<style>
  .toast {
    margin: 0 0 0.4rem;
    padding: 0 0 0.4rem;
    font-size: 0.8rem;
    line-height: 1.45;
    border-bottom: 1px solid var(--bos-border);
  }
  .positive {
    color: var(--bos-neon-cyan);
  }
  .negative {
    color: var(--bos-neon-magenta);
  }
  .neutral {
    color: var(--bos-text-muted);
  }
</style>
