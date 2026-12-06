<script lang="ts">
  import BoardMap from "../../src/board/BoardMap.svelte";
  import type { PlayerRow } from "../../src/api";

  let players = $state<PlayerRow[]>([
    { id: "ada", name: "Ada", node_id: "Earth", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false },
  ]);

  export function moveTo(nodeId: string) {
    players = [{ ...players[0], node_id: nodeId }];
  }
</script>

<BoardMap
  {players}
  deeds={{}}
  events={[{
    kind: "moved",
    player_id: "ada",
    node_id: "Station_1",
    path: ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury", "Station_1"],
  }]}
/>
