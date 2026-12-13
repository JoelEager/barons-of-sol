<script lang="ts">
  import EventLog from "./EventLog.svelte";
  import { shieldMapGestures } from "../layout/panelGesture";
  import type { GameEvent } from "./eventLogModel";
  import {
    EVENT_LOG_DRAWER_WIDTH_REM,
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
  style={`--drawer-w: ${EVENT_LOG_DRAWER_WIDTH_REM}rem`}
  use:shieldMapGestures
  aria-label="Event log"
>
  <div class="panel">
    <EventLog {events} {names} {aiPlayers} variant="drawer" {open} onToggle={toggle} />
  </div>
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
    position: absolute;
    top: 3.5rem;
    left: 0.65rem;
    flex: none;
    width: 16rem;
    height: auto;
    overflow: hidden;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-bevel);
    box-shadow: var(--bos-shadow-panel);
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
</style>