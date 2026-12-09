<script lang="ts">
  import { onMount } from "svelte";
  import { playerShipColor } from "./boardLayout";
  import {
    BREAKUP_DURATION_MS,
    breakupAnimationCss,
    breakupPieceMotions,
    breakupSparks,
    INTACT_ROCKET_PATH,
  } from "./eliminationBreakupAnimation";

  interface Props {
    instanceId: string;
    playerId: string;
    x: number;
    y: number;
    seed: number;
    onDone?: () => void;
  }

  let { instanceId, playerId, x, y, seed, onDone }: Props = $props();

  const shipColor = $derived(playerShipColor(playerId));
  const css = $derived(breakupAnimationCss(instanceId, shipColor, seed));
  const pieces = $derived(breakupPieceMotions(seed));
  const sparks = $derived(breakupSparks(seed));

  onMount(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    const timer = setTimeout(() => onDone?.(), BREAKUP_DURATION_MS);
    return () => {
      style.remove();
      clearTimeout(timer);
    };
  });
</script>

<g
  class="ship-breakup-wreck"
  transform={`translate(${x} ${y})`}
  pointer-events="none"
  aria-hidden="true"
>
  <g style={`--ship-color: ${shipColor}`}>
    <path
      class="breakup-intact"
      style={`animation: ${instanceId}-hull ${BREAKUP_DURATION_MS}ms linear forwards`}
      d={INTACT_ROCKET_PATH}
      fill={shipColor}
      stroke="#05070f"
      stroke-width="1.5"
      stroke-linejoin="round"
      paint-order="stroke fill"
    />
    {#each pieces as piece (piece.id)}
      <path
        class="breakup-piece"
        style={`animation: ${instanceId}-piece-${piece.id} ${BREAKUP_DURATION_MS}ms linear forwards`}
        d={piece.path}
        fill={shipColor}
        stroke="#05070f"
        stroke-width="1.2"
        stroke-linejoin="round"
        paint-order="stroke fill"
      />
    {/each}
    {#each Array.from({ length: sparks.length }, (_, sparkIndex) => sparkIndex) as index (index)}
      <circle
        class="breakup-spark"
        r="0.65"
        fill="#ffe8a3"
        style={`animation: ${instanceId}-spark-${index} ${BREAKUP_DURATION_MS}ms ease-out forwards`}
      />
    {/each}
  </g>
</g>

<style>
  .breakup-intact,
  .breakup-piece,
  .breakup-spark {
    transform-box: fill-box;
    transform-origin: center;
  }
</style>