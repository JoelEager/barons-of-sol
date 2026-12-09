<script lang="ts">
  import type { DeedRow } from "../api";
  import { nodeLabel } from "../actions/actions";

  interface Props {
    groups: { id: string; name: string; color: string; nodeIds: string[] }[];
    deeds: Record<string, DeedRow>;
    onOpenDeed?: (nodeId: string) => void;
    /** When provided, each row shows a checkbox bound to this selection. */
    selected?: string[];
    onToggle?: (nodeId: string) => void;
  }

  let { groups, deeds, onOpenDeed, selected, onToggle }: Props = $props();
</script>

<div class="deed-groups">
  {#each groups as group (group.id)}
    <section class="deed-group">
      <h4 style={`color: ${group.color}`}>{group.name}</h4>
      <ul>
        {#each group.nodeIds as nodeId (nodeId)}
          <li class:pick={selected !== undefined}>
            {#if selected !== undefined}
              <input
                type="checkbox"
                aria-label={`Select ${nodeLabel(nodeId)}`}
                checked={selected.includes(nodeId)}
                onchange={() => onToggle?.(nodeId)}
              />
            {/if}
            {#if onOpenDeed}
              <button
                type="button"
                class="deed-link"
                onclick={() => onOpenDeed(nodeId)}
              >{nodeLabel(nodeId)}</button>
            {:else}
              {nodeLabel(nodeId)}
            {/if}
            {#if deeds[nodeId]?.has_station}<span class="tag">depot</span>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .deed-groups {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.86rem;
    line-height: 1.35;
  }
  .deed-group h4 {
    margin: 0 0 0.1rem;
    font-size: inherit;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .deed-group ul {
    margin: 0;
    padding-left: 0.55rem;
    list-style: none;
  }
  li.pick {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  li.pick input[type="checkbox"] {
    width: 1rem;
    height: 1rem;
    margin: 0;
    flex-shrink: 0;
  }
  .tag {
    margin-left: 0.25rem;
    font-size: 0.65rem;
    color: var(--bos-accent);
    text-transform: uppercase;
  }
  .deed-link {
    border: none;
    padding: 0;
    background: transparent;
    font: inherit;
    color: var(--bos-neon-cyan);
    cursor: pointer;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 0.12em;
  }
  .deed-link:hover {
    color: var(--bos-accent);
  }
</style>
