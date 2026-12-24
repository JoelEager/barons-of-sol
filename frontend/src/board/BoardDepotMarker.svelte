<script lang="ts">
  import type { BoardNode } from "./board";
  import { FUEL_DEPOT_PATH, markerTop } from "./nodeMarkers";

  interface Props {
    node: BoardNode;
  }

  let { node }: Props = $props();
</script>

<path
  class="depot"
  transform={`translate(0 ${markerTop(node)})`}
  d={FUEL_DEPOT_PATH}
  pointer-events="none"
/>

<style>
  .depot {
    fill: #f4f7ff;
    stroke: #05070f;
    stroke-width: 0.9;
    stroke-linejoin: round;
    paint-order: stroke fill;
  }
</style>
