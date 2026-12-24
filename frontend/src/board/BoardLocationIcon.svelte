<script lang="ts">
  import type { BoardNode } from "./board";
  import {
    locationIconFill,
    locationIconPath,
    locationIconScale,
  } from "./nodeMarkers";

  interface Props {
    node: BoardNode;
    filterId?: string;
    pointerEvents?: "none";
  }

  let { node, filterId, pointerEvents }: Props = $props();

  const icon = $derived(locationIconPath(node.kind, node));
  const strokeWidth = $derived(
    node.kind === "space" || node.kind === "space_bar" || node.kind === "well_orbit" || node.kind === "well_pull"
      ? 0.35
      : 0.8,
  );
</script>

<g transform={`scale(${locationIconScale(node.kind)})`} pointer-events={pointerEvents}>
  {#if icon}
    <path
      d={icon}
      fill={locationIconFill(node.kind)}
      fill-rule="nonzero"
      stroke="#05070f"
      stroke-width={strokeWidth}
      stroke-linejoin="round"
      stroke-linecap="round"
      paint-order="stroke fill"
      filter={filterId ? `url(#${filterId})` : undefined}
    />
  {/if}
</g>
