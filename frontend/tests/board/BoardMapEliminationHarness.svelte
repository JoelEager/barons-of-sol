<script lang="ts">
  import BoardMap from "../../src/board/BoardMap.svelte";
  import type { GameEvent, PlayerRow } from "../../src/api";

  let players = $state<PlayerRow[]>([
    { id: "ada", name: "Ada", node_id: "Earth", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false },
  ]);
  let events = $state<GameEvent[]>([
    { kind: "game_started", player_id: "ada" },
  ]);

  export function eliminate(appended: GameEvent[]) {
    players = [{ ...players[0], node_id: "", eliminated: true }];
    events = [...events, ...appended];
  }
</script>

<BoardMap {players} deeds={{}} {events} />
