<script lang="ts">
  import { groupColor } from "./boardLayout";
  import type { GasGiantMarker } from "./gasGiants";
  import BoardNodeLabel from "./BoardNodeLabel.svelte";

  interface Props {
    giant: GasGiantMarker;
    shaded?: boolean;
    shadeId?: string;
    labeled?: boolean;
    labelVisible?: boolean;
  }

  let {
    giant,
    shaded = true,
    shadeId = "planet-shade",
    labeled = false,
    labelVisible = false,
  }: Props = $props();
</script>

{#if giant.id === "Saturn" && shaded}
  <ellipse
    class="saturn-ring"
    cx={giant.cx}
    cy={giant.cy}
    rx={giant.r * 2.2}
    ry={giant.r * 0.62}
    transform={`rotate(-14 ${giant.cx} ${giant.cy})`}
  />
{/if}
<circle cx={giant.cx} cy={giant.cy} r={giant.r} fill={groupColor(giant.id)} />
{#if shaded}
  <circle cx={giant.cx} cy={giant.cy} r={giant.r} fill={`url(#${shadeId})`} />
{/if}
{#if giant.id === "Saturn" && shaded}
  <path
    class="saturn-ring"
    d={`M ${giant.cx - giant.r * 2.2} ${giant.cy} A ${giant.r * 2.2} ${giant.r * 0.62} 0 0 0 ${giant.cx + giant.r * 2.2} ${giant.cy}`}
    transform={`rotate(-14 ${giant.cx} ${giant.cy})`}
  />
{/if}
{#if labeled}
  <BoardNodeLabel text={giant.name} x={giant.cx} y={giant.cy} visible={labelVisible} body />
{/if}

<style>
  .saturn-ring {
    fill: none;
    stroke: #82703f;
    stroke-width: 4;
  }
</style>
