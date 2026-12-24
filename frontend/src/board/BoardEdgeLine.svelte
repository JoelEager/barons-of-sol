<script lang="ts">
  interface Props {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    selected?: boolean;
  }

  let { x1, y1, x2, y2, selected = false }: Props = $props();
</script>

<line {x1} {y1} {x2} {y2} class="edge" class:selected-edge={selected} />

<style>
  .edge {
    stroke: #5c8fd6;
    stroke-width: 1.65;
    stroke-opacity: 0.9;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.35));
  }
  .edge.selected-edge {
    stroke: #a5d8ff;
    stroke-width: 2.4;
    stroke-opacity: 1;
  }
</style>
