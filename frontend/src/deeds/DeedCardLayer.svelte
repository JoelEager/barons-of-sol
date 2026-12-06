<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { DeedRow, PlayerRow } from "../api";
  import { trapTabKey } from "./deedCardA11y";
  import { playSoundEffect } from "../audio/soundEffects";
  import DeedCard from "./DeedCard.svelte";

  export interface DeedCardAnchor {
    x: number;
    y: number;
  }

  interface Props {
    nodeId: string | null;
    deeds: Record<string, DeedRow>;
    players: PlayerRow[];
    mobile?: boolean;
    anchor?: DeedCardAnchor | null;
    onClose: () => void;
  }

  let { nodeId, deeds, players, mobile = false, anchor = null, onClose }: Props = $props();

  let panelEl: HTMLDivElement | undefined = $state();
  let backdropEl: HTMLButtonElement | undefined = $state();
  let reducedMotion = $state(false);
  let returnFocusEl: HTMLElement | null = null;

  let panelStyle = $state("");

  function reposition() {
    if (!panelEl) {
      panelStyle = "";
      return;
    }
    if (mobile) {
      panelStyle = "";
      return;
    }
    if (!anchor) {
      const rect = panelEl.getBoundingClientRect();
      const left = Math.max(12, (window.innerWidth - rect.width) / 2);
      const top = Math.max(12, (window.innerHeight - rect.height) / 2);
      panelStyle = `left:${left}px;top:${top}px;`;
      return;
    }
    const margin = 12;
    const gap = 14;
    const rect = panelEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.x + gap;
    let top = anchor.y - rect.height / 2;
    if (left + rect.width > vw - margin) {
      left = anchor.x - gap - rect.width;
    }
    if (left < margin) left = margin;
    if (top < margin) top = margin;
    if (top + rect.height > vh - margin) top = vh - margin - rect.height;
    panelStyle = `left:${left}px;top:${top}px;`;
  }

  $effect(() => {
    nodeId;
    anchor;
    mobile;
    void tick().then(reposition);
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (panelEl) trapTabKey(event, panelEl);
  }

  $effect(() => {
    if (!nodeId) return;
    playSoundEffect("deed-card", { volumeScale: 0.55 });
    returnFocusEl = document.activeElement as HTMLElement | null;
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    void tick().then(() => {
      reposition();
      panelEl?.querySelector<HTMLElement>("button.close-btn")?.focus();
    });
    return () => {
      returnFocusEl?.focus?.();
      returnFocusEl = null;
    };
  });

  onMount(() => {
    const onResize = () => reposition();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });
</script>

<svelte:window onkeydown={nodeId ? onKeydown : undefined} />

{#if nodeId}
  <button
    type="button"
    class="backdrop"
    class:mobile
    bind:this={backdropEl}
    aria-label="Close deed card"
    onclick={onClose}
  ></button>
  <div
    bind:this={panelEl}
    class="dialog bos-panel"
    class:mobile
    class:reduced-motion={reducedMotion}
    style={panelStyle}
    role="dialog"
    aria-modal="true"
    aria-labelledby="deed-card-title"
  >
    <button type="button" class="close-btn bos-btn" onclick={onClose} aria-label="Close deed card">
      ✕
    </button>
    <DeedCard {nodeId} {deeds} {players} />
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 24;
    border: none;
    padding: 0;
    margin: 0;
    background: rgba(4, 8, 16, 0.45);
    cursor: default;
  }
  .backdrop.mobile {
    z-index: 26;
  }
  .dialog {
    position: fixed;
    z-index: 25;
    width: min(22rem, calc(100vw - 1.25rem));
    max-height: min(80dvh, 32rem);
    overflow: auto;
    padding: 0.65rem 0.7rem 0.75rem;
  }
  .dialog.mobile {
    z-index: 27;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    max-height: min(70dvh, 28rem);
    border-radius: var(--bos-radius-lg) var(--bos-radius-lg) 0 0;
    animation: deed-slide-up 0.28s ease-out;
  }
  .dialog.reduced-motion.mobile {
    animation: none;
  }
  .close-btn {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    z-index: 1;
    min-width: 2rem;
    min-height: 2rem;
    padding: 0;
    line-height: 1;
  }
  @keyframes deed-slide-up {
    from {
      transform: translateY(100%);
    }
    to {
      transform: translateY(0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dialog.mobile {
      animation: none;
    }
  }
</style>