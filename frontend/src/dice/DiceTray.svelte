<script lang="ts">
  import { onDestroy } from "svelte";
  import { FACE_PIPS, ROLL_DURATION_MS, rollAnimationCss } from "./diceRollAnimation";
  import type { DiceTrayDisplay } from "./diceRollModel";

  interface Props {
    display: DiceTrayDisplay | null;
    animate?: boolean;
    mobile?: boolean;
    mobileSheetHeight?: number;
    onAnimationDone?: () => void;
  }

  let {
    display,
    animate = false,
    mobile = false,
    mobileSheetHeight = 140,
    onAnimationDone,
  }: Props = $props();

  let rolling = $state(false);
  let show1 = $state(1);
  let show2 = $state(1);

  // Non-reactive bookkeeping: read/written only inside the effect and timer.
  // Keeping these out of $state prevents the effect from re-triggering itself
  // and tearing down an in-flight roll.
  let activeKey = "";
  let rollTimer: ReturnType<typeof setTimeout> | undefined;
  let injectedStyle: HTMLStyleElement | undefined;

  const PIP_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

  function stopRolling() {
    if (rollTimer !== undefined) {
      clearTimeout(rollTimer);
      rollTimer = undefined;
    }
    injectedStyle?.remove();
    injectedStyle = undefined;
    rolling = false;
  }

  onDestroy(stopRolling);

  $effect(() => {
    if (!display) {
      activeKey = "";
      stopRolling();
      return;
    }

    if (!animate) {
      activeKey = "";
      stopRolling();
      show1 = display.die1;
      show2 = display.die2;
      return;
    }

    const key = String(display.sourceIndex);
    if (key === activeKey) return;
    if (typeof document === "undefined") return;
    const { die1, die2 } = display;
    stopRolling();
    activeKey = key;
    rolling = true;
    injectedStyle = document.createElement("style");
    injectedStyle.textContent = rollAnimationCss(die1, die2);
    document.head.appendChild(injectedStyle);

    rollTimer = setTimeout(() => {
      stopRolling();
      show1 = die1;
      show2 = die2;
      onAnimationDone?.();
    }, ROLL_DURATION_MS + 30);
  });

  function pipVisible(face: number, slot: number): boolean {
    return FACE_PIPS[face]?.includes(slot) ?? false;
  }
</script>

{#if display}
  <div
    class="dice-tray"
    class:mobile
    style={mobile ? `--sheet-h: ${mobileSheetHeight};` : undefined}
    aria-hidden="true"
  >
    <div class="die" class:rolling style={rolling ? `animation: d1-lock ${ROLL_DURATION_MS}ms ease-out forwards;` : ""}>
      <div class="pip-grid">
        {#each PIP_SLOTS as slot (slot)}
          <span
            class="pip"
            class:lit={!rolling && pipVisible(show1, slot)}
            class:rolling
            style={rolling ? `animation: d1-p-${slot} ${ROLL_DURATION_MS}ms steps(1, end) forwards;` : ""}
          ></span>
        {/each}
      </div>
    </div>
    <div
      class="die"
      class:rolling
      style={rolling ? `animation: d2-lock ${ROLL_DURATION_MS}ms ease-out forwards;` : ""}
    >
      <div class="pip-grid">
        {#each PIP_SLOTS as slot (slot)}
          <span
            class="pip"
            class:lit={!rolling && pipVisible(show2, slot)}
            class:rolling
            style={rolling ? `animation: d2-p-${slot} ${ROLL_DURATION_MS}ms steps(1, end) forwards;` : ""}
          ></span>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .dice-tray {
    display: flex;
    gap: 0.4rem;
    pointer-events: none;
  }
  .die {
    width: 2.75rem;
    height: 2.75rem;
    padding: 0.35rem;
    border-radius: var(--bos-radius-bevel);
    border: 1px solid var(--bos-border);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    box-shadow: var(--bos-shadow-panel);
    box-sizing: border-box;
  }
  .dice-tray.mobile .die {
    width: 2.25rem;
    height: 2.25rem;
    padding: 0.28rem;
  }
  .pip-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    width: 100%;
    height: 100%;
    gap: 0;
  }
  .pip {
    width: 0.35rem;
    height: 0.35rem;
    margin: auto;
    border-radius: 50%;
    background: var(--bos-neon-cyan);
    opacity: 0;
    box-shadow: 0 0 6px rgba(60, 242, 255, 0.55);
  }
  .dice-tray.mobile .pip {
    width: 0.28rem;
    height: 0.28rem;
  }
  .pip.lit {
    opacity: 1;
  }
  .pip.rolling {
    opacity: 0;
  }
</style>