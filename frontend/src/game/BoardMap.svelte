<script lang="ts">
  import { board, type BoardData } from "./board";
  import type { DeedRow, PlayerRow } from "./api";

  interface Props {
    players: PlayerRow[];
    deeds: Record<string, DeedRow>;
    data?: BoardData;
  }

  let { players, deeds, data = board }: Props = $props();

  function shipsAt(nodeId: string): PlayerRow[] {
    return players.filter((player) => !player.eliminated && player.node_id === nodeId);
  }

  function ownerLabel(nodeId: string): string {
    const deed = data.nodes.find((node) => node.id === nodeId)?.deed;
    if (!deed) return "";
    const owner = deeds[nodeId]?.owner_id;
    if (!owner) return "Syndicate";
    const player = players.find((row) => row.id === owner);
    return player?.name ?? owner;
  }
</script>

<section class="map">
  {#each data.nodes as node (node.id)}
    {@const group = node.deed?.group ?? "Docks"}
    {@const color = data.groups[group]?.color ?? "#444"}
  <article class="node" style={`border-color: ${color}`}>
      <header>
        <strong>{node.name}</strong>
        <span class="kind">{node.kind}</span>
      </header>
      {#if node.deed}
        <p class="deed">Owner: {ownerLabel(node.id)}{deeds[node.id]?.has_station ? " + station" : ""}</p>
      {/if}
      {#if shipsAt(node.id).length}
        <ul class="ships">
          {#each shipsAt(node.id) as ship}
            <li>{ship.name} — {ship.fuel} pellets, {ship.credits} Credits</li>
          {/each}
        </ul>
      {/if}
    </article>
  {/each}
</section>

<style>
  .map {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.5rem;
    max-height: 24rem;
    overflow: auto;
    padding: 0.25rem;
    border: 1px solid #ccc;
    border-radius: 0.5rem;
    background: #0b1020;
    color: #e8ecf4;
  }
  .node {
    border: 2px solid #666;
    border-radius: 0.35rem;
    padding: 0.35rem 0.5rem;
    font-size: 0.8rem;
    background: #141a2e;
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 0.25rem;
  }
  .kind {
    opacity: 0.7;
    text-transform: uppercase;
    font-size: 0.65rem;
  }
  .deed {
    margin: 0.25rem 0 0;
    opacity: 0.85;
  }
  .ships {
    margin: 0.35rem 0 0;
    padding-left: 1rem;
  }
</style>