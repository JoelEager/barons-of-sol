<script lang="ts">
  import EventLog from "./EventLog.svelte";
  import { shieldMapGestures } from "../layout/panelGesture";
  import type { GameEvent } from "./eventLogModel";
  import {
    EVENT_LOG_DRAWER_WIDTH_REM,
    EVENT_LOG_TAB_WIDTH_REM,
    writeLogOpenPreference,
  } from "../layout/gameLayout";

  interface Props {
    open: boolean;
    events: GameEvent[];
    names: Record<string, string>;
    aiPlayers?: Record<string, boolean>;
    onToggle?: (open: boolean) => void;
  }

  let {
    open = $bindable(true),
    events,
    names,
    aiPlayers = {},
    onToggle,
  }: Props = $props();

  function toggle() {
    open = !open;
    writeLogOpenPreference(typeof localStorage !== "undefined" ? localStorage : undefined, open);
    onToggle?.(open);
  }
</script>

<aside
  class="drawer"
  class:collapsed={!open}
  style={`--drawer-w: ${EVENT_LOG_DRAWER_WIDTH_REM}rem; --tab-w: ${EVENT_LOG_TAB_WIDTH_REM}rem`}
  use:shieldMapGestures
  aria-label="Event log"
>
  {#if open}
    <div class="panel">
      <EventLog {events} {names} {aiPlayers} variant="drawer" />
    </div>
  {/if}
  <button
    type="button"
    class="tab bos-display"
    aria-expanded={open}
    aria-label={open ? "Collapse event log" : "Expand event log"}
    onclick={toggle}
  >
    Log
  </button>
</aside>

<style>
  .drawer {
    position: relative;
    flex: 0 0 var(--drawer-w);
    width: var(--drawer-w);
    height: 100%;
    display: flex;
    min-height: 0;
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    border-right: 1px solid var(--bos-border);
    box-shadow: 4px 0 24px rgba(0, 0, 0, 0.35);
    z-index: 4;
  }
  .drawer.collapsed {
    flex: 0 0 var(--tab-w);
    width: var(--tab-w);
    background: transparent;
    border-right: none;
    box-shadow: none;
  }
  .panel {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }
  .panel :global(.log) {
    flex: 1;
    min-height: 0;
    max-height: none;
    border: none;
    border-radius: 0;
    background: transparent;
  }
  .tab {
    position: absolute;
    top: 50%;
    right: 0;
    transform: translate(100%, -50%);
    width: var(--tab-w);
    min-height: 5.5rem;
    padding: 0.5rem 0.35rem;
    border: 1px solid var(--bos-border);
    border-left: none;
    border-radius: 0 var(--bos-radius-md) var(--bos-radius-md) 0;
    background: var(--bos-bg-panel-solid);
    color: var(--bos-neon-cyan);
    font-size: 0.72rem;
    letter-spacing: 0.12em;
    writing-mode: vertical-rl;
    cursor: pointer;
    box-shadow: var(--bos-shadow-panel);
  }
  .drawer.collapsed .tab {
    position: relative;
    top: auto;
    right: auto;
    transform: none;
    min-height: 100%;
    border-left: 1px solid var(--bos-border);
    border-radius: 0 var(--bos-radius-md) var(--bos-radius-md) 0;
  }
  .tab:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
</style>