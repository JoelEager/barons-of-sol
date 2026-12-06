<script lang="ts">
  import BoardMap from "../../src/board/BoardMap.svelte";
  import type { DeedRow, GameEvent, PlayerRow } from "../../src/api";

  let players = $state<PlayerRow[]>([
    { id: "ada", name: "Ada", node_id: "Earth", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false, is_ai: true },
    { id: "bea", name: "Bea", node_id: "Station_2", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false },
    { id: "cy", name: "Cy", node_id: "Venus", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false, is_ai: true },
  ]);
  let deeds = $state<Record<string, DeedRow>>({});
  let events = $state<GameEvent[]>([]);

  export function movePlayers(
    positions: Record<string, string>,
    nextDeeds: Record<string, DeedRow>,
    nextEvents: GameEvent[],
  ) {
    players = players.map((player) => ({
      ...player,
      node_id: positions[player.id] ?? player.node_id,
    }));
    deeds = nextDeeds;
    events = nextEvents;
  }

  export function moveTo(
    nodeId: string,
    nextDeeds: Record<string, DeedRow>,
    nextEvents: GameEvent[],
  ) {
    movePlayers({ ada: nodeId }, nextDeeds, nextEvents);
  }
</script>

<BoardMap {players} {deeds} {events} currentPlayerId="bea" />
