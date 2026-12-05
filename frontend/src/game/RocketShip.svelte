<script lang="ts">
  import { bobDelayForPlayer } from "./shipMotion";
  import { playerShipColor } from "./boardLayout";

  interface Props {
    playerId: string;
    playerName: string;
    x: number;
    y: number;
    current: boolean;
    hopping: boolean;
    motionPaused: boolean;
    reducedMotion: boolean;
  }

  let {
    playerId,
    playerName,
    x,
    y,
    current,
    hopping,
    motionPaused,
    reducedMotion,
  }: Props = $props();

  const delay = $derived(bobDelayForPlayer(playerId));
  const bobOn = $derived(!hopping && !motionPaused && !reducedMotion);
  const fill = $derived(playerShipColor(playerId));

  const rocketPath =
    "M0,-12 L6.3,5.2 L2.7,5.2 L2.7,9.8 L-2.7,9.8 L-2.7,5.2 L-6.3,5.2 Z";
</script>

<g transform={`translate(${x} ${y})`}>
  <g
    class="rocket-inner"
    class:bob={bobOn}
    class:hopping
    style={`--bob-delay: ${delay}s`}
  >
    {#if current}
      <circle class="turn-halo" r="13" cx="0" cy="-2" />
    {/if}
    <path
      class="rocket-glow"
      d={rocketPath}
      fill={fill}
      stroke={fill}
      stroke-width="2.5"
      opacity="0.4"
    />
    <path
      class="rocket-body"
      d={rocketPath}
      fill={fill}
      stroke="#05070f"
      stroke-width="2.4"
      paint-order="stroke fill"
    >
      <title>{playerName}</title>
    </path>
  </g>
</g>

<style>
  .rocket-inner.bob {
    animation: rocket-bob 2.6s ease-in-out infinite;
    animation-delay: var(--bob-delay, 0s);
    transform-box: fill-box;
    transform-origin: center;
  }
  .rocket-inner.hopping {
    animation: none;
  }
  @keyframes rocket-bob {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-1.5px);
    }
  }
  .turn-halo {
    fill: none;
    stroke: #3cf2ff;
    stroke-width: 2.8;
    transform-box: fill-box;
    transform-origin: center;
    animation: halo-pulse 1.4s ease-in-out infinite;
  }
  @keyframes halo-pulse {
    0%,
    100% {
      transform: scale(1);
      opacity: 0.95;
    }
    50% {
      transform: scale(1.35);
      opacity: 0.45;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rocket-inner.bob,
    .turn-halo {
      animation: none;
    }
  }
</style>