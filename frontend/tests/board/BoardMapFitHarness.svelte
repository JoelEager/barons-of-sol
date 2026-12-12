<script lang="ts">
  import BoardMap from "../../src/board/BoardMap.svelte";
  import type { PlayerRow } from "../../src/api";

  const players: PlayerRow[] = [
    { id: "ada", name: "Ada", node_id: "Earth", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false },
    { id: "bea", name: "Bea", node_id: "Mars", credits: 1995, fuel: 20, unplaced_stations: 0, eliminated: false },
  ];

  let { mobileMap = false } = $props();
  let currentPlayerId = $state("ada");
  let fitTick = $state(0);
  let boardMap: BoardMap | undefined = $state();

  export function setCurrentPlayer(id: string) {
    currentPlayerId = id;
  }

  export function zoomIn() {
    boardMap?.zoomIn();
  }

  export function bumpFit() {
    fitTick += 1;
  }
</script>

<BoardMap bind:this={boardMap} {players} deeds={{}} {currentPlayerId} {mobileMap} {fitTick} />
