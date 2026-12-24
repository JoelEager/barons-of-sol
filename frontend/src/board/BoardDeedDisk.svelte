<script lang="ts">
  import type { BoardNode } from "./board";
  import { groupColor } from "./boardLayout";

  interface Props {
    node: BoardNode;
    r: number;
    shaded?: boolean;
    shadeId?: string;
    filterId?: string;
    pointer?: boolean;
  }

  let {
    node,
    r,
    shaded = true,
    shadeId = "planet-shade",
    filterId,
    pointer = false,
  }: Props = $props();
</script>

<circle
  {r}
  fill={groupColor(node.deed?.group ?? "Earth")}
  stroke="#1a1f36"
  stroke-width="1.2"
  opacity="1"
  filter={filterId ? `url(#${filterId})` : undefined}
  class:deed-pointer={pointer}
/>
{#if shaded}
  <circle {r} fill={`url(#${shadeId})`} pointer-events="none" />
  <circle
    {r}
    fill="none"
    stroke="#1a1f36"
    stroke-width="1.2"
    pointer-events="none"
  />
{/if}

<style>
  .deed-pointer {
    cursor: pointer;
  }
</style>
