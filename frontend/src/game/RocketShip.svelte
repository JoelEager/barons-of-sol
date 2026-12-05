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
    "M0,-13 L3.2,-4 L3.2,3.2 L6.8,8.8 L2.3,7.2 L2.3,10.4 L-2.3,10.4 L-2.3,7.2 L-6.8,8.8 L-3.2,3.2 L-3.2,-4 Z";

  // Flanking lines run beside the hull. The center pair is drawn under the
  // rocket, so only the tips show ahead of the nose and behind the nozzle.
  const streaks = [
    { d: "M-7.8,-22 L-8.8,20", w: 0.95, opacity: 1, dash: 16, gap: 9, dur: "0.55s", delay: "0s" },
    { d: "M-11.2,-16 L-12.6,22", w: 0.62, opacity: 0.85, dash: 12, gap: 10, dur: "0.68s", delay: "0.16s" },
    { d: "M-14.4,-10 L-16,18", w: 0.42, opacity: 0.6, dash: 9, gap: 11, dur: "0.6s", delay: "0.34s" },
    { d: "M8.2,-20 L9.2,22", w: 0.9, opacity: 1, dash: 15, gap: 10, dur: "0.58s", delay: "0.08s" },
    { d: "M11.6,-14 L13.2,20", w: 0.58, opacity: 0.8, dash: 11, gap: 11, dur: "0.72s", delay: "0.24s" },
    { d: "M15,-8 L16.6,16", w: 0.4, opacity: 0.55, dash: 8, gap: 10, dur: "0.5s", delay: "0.4s" },
    { d: "M-1.5,-24 L-2.1,26", w: 0.7, opacity: 0.9, dash: 14, gap: 8, dur: "0.52s", delay: "0.12s" },
    { d: "M1.7,-22 L1.1,25", w: 0.55, opacity: 0.75, dash: 12, gap: 9, dur: "0.64s", delay: "0.3s" },
  ];
</script>

<g transform={`translate(${x} ${y})`}>
  <g
    class="rocket-inner"
    class:bob={bobOn}
    class:hopping
    style={`--bob-delay: ${delay}s`}
  >
    {#if current}
      <g class="lightspeed" pointer-events="none">
        {#each streaks as streak}
          <path
            class="streak"
            d={streak.d}
            stroke-width={streak.w}
            stroke-dasharray={`${streak.dash} ${streak.gap}`}
            opacity={streak.opacity}
          >
            {#if !reducedMotion}
              <animate
                attributeName="stroke-dashoffset"
                from="0"
                to={String(-(streak.dash + streak.gap))}
                dur={streak.dur}
                begin={streak.delay}
                repeatCount="indefinite"
              />
            {/if}
          </path>
        {/each}
      </g>
    {/if}
    <path
      class="rocket-glow"
      d={rocketPath}
      fill={fill}
      stroke={fill}
      stroke-width="1.4"
      opacity="0.35"
    />
    <path
      class="rocket-body"
      d={rocketPath}
      fill={fill}
      stroke="#05070f"
      stroke-width="1.15"
      stroke-linejoin="round"
      paint-order="stroke fill"
    >
      <title>{playerName}</title>
    </path>
    <circle class="porthole" cx="0" cy="-1.2" r="1.7" />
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
  .porthole {
    fill: #06101c;
    stroke: #f8f9fa;
    stroke-width: 0.45;
  }
  @keyframes rocket-bob {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-3px);
    }
  }
  .streak {
    stroke: #f8f9fa;
    stroke-linecap: round;
    fill: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .rocket-inner.bob {
      animation: none;
    }
  }
</style>