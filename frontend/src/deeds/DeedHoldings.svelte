<script lang="ts">
  import { deedsGroupedByPlayer, nodeLabel } from "../actions/actions";
  import { FUEL_DEPOT_NAME } from "../config";
  import { playerShipColor } from "../board/boardLayout";
  import type { DeedRow, PlayerRow } from "../api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
  }

  let { players, deeds }: Props = $props();

  const groups = $derived(deedsGroupedByPlayer(players, deeds));
  const deedCount = $derived(groups.reduce((n, g) => n + g.nodeIds.length, 0));
</script>

<details class="holdings">
  <summary>Property holdings ({deedCount})</summary>
  <div class="columns">
    {#each groups as group (group.playerId)}
      <section class="owner-col">
        <h3 style={`color: ${playerShipColor(group.playerId)}`}>{group.playerName}</h3>
        {#if group.nodeIds.length === 0}
          <p class="empty">No deeds</p>
        {:else}
          <ul>
            {#each group.nodeIds as nodeId}
              <li>
                {nodeLabel(nodeId)}
                {#if deeds[nodeId]?.has_station}<span class="tag">{FUEL_DEPOT_NAME}</span>{/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/each}
  </div>
</details>

<style>
  .holdings {
    margin-top: 0.5rem;
    padding: 0.5rem 0.65rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.5rem;
    background: #f9fafb;
    font-size: 0.85rem;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0.65rem 1rem;
    margin-top: 0.65rem;
    align-items: start;
  }
  @media (max-width: 600px) {
    .columns {
      grid-template-columns: repeat(auto-fit, minmax(6.75rem, 1fr));
    }
    summary {
      min-height: 2.75rem;
      display: flex;
      align-items: center;
    }
  }
  .owner-col {
    min-width: 0;
    padding: 0.35rem 0.45rem;
    background: #fff;
    border: 1px solid #e4e7ec;
    border-radius: 0.4rem;
  }
  h3 {
    margin: 0 0 0.35rem;
    font-size: 0.88rem;
    word-break: break-word;
  }
  .empty {
    margin: 0;
    font-size: 0.8rem;
    color: #667085;
    font-style: italic;
  }
  ul {
    margin: 0;
    padding-left: 1rem;
    line-height: 1.4;
  }
  .tag {
    margin-left: 0.35rem;
    font-size: 0.72rem;
    color: #b54708;
    text-transform: uppercase;
  }
</style>