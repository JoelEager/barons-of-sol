<script lang="ts">
  import { tick } from "svelte";
  import ActionPanel from "../actions/ActionPanel.svelte";
  import EventLog from "../eventLog/EventLog.svelte";
  import Toast from "../eventLog/Toast.svelte";
  import type { ToastEntry } from "../eventLog/toastModel";
  import PlayerCards from "../players/PlayerCards.svelte";
  import { shieldMapGestures } from "./panelGesture";
  import type { DeedRow, GameSnapshot, PublicState } from "../api";
  import type { GameEvent } from "../eventLog/eventLogModel";
  import { shouldScrollToNewEvents } from "../eventLog/eventLogScroll";
  import { playerDisplayName } from "../players/playerNames";
  import type { HowToSectionId } from "../howto/howToSections";

  type Tab = "action" | "log" | "players";

  interface Props {
    snapshot: GameSnapshot;
    names: Record<string, string>;
    aiPlayers: Record<string, boolean>;
    playerId: string;
    myTurn: boolean;
    currentPlayerId?: string;
    hasToken: boolean;
    showDiceInputs: boolean;
    dieA: number;
    dieB: number;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    deeds: Record<string, DeedRow>;
    toastEntries?: ToastEntry[];
    onSheetHeight?: (px: number) => void;
    onOpenDeed?: (nodeId: string) => void;
    onOpenHowTo?: (sectionId?: HowToSectionId) => void;
  }

  let {
    snapshot,
    names,
    aiPlayers,
    playerId,
    myTurn,
    currentPlayerId = "",
    hasToken,
    showDiceInputs,
    dieA = $bindable(),
    dieB = $bindable(),
    pickDice,
    act,
    deeds,
    toastEntries = [],
    onSheetHeight,
    onOpenDeed,
    onOpenHowTo,
  }: Props = $props();

  let tab = $state<Tab>("action");
  let expanded = $state(false);
  let sheetEl: HTMLElement | undefined = $state();
  let bodyEl: HTMLElement | undefined = $state();
  let previousTab: Tab = "action";
  let previousLogEventCount = 0;

  const publicState = $derived(snapshot.state as PublicState);
  const activePlayerId = $derived(currentPlayerId || publicState.currentPlayerId);
  const events = $derived((snapshot.state.log ?? []) as GameEvent[]);

  $effect(() => {
    if (!sheetEl) return;
    const report = () => onSheetHeight?.(sheetEl?.getBoundingClientRect().height ?? 0);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(sheetEl);
    return () => ro.disconnect();
  });

  function scrollLogToBottom() {
    if (!bodyEl || tab !== "log") return;
    const log = bodyEl.querySelector<HTMLElement>(".log");
    if (log) log.scrollTop = log.scrollHeight;
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  $effect(() => {
    const eventCount = events.length;
    const currentTab = tab;
    const openedLog = currentTab === "log" && previousTab !== "log";
    const appendedEvents = shouldScrollToNewEvents(previousLogEventCount, eventCount);
    const shouldScroll = currentTab === "log" && (openedLog || appendedEvents);
    previousTab = currentTab;
    previousLogEventCount = eventCount;
    if (shouldScroll) void tick().then(scrollLogToBottom);
  });

  function pickTab(next: Tab) {
    if (tab === next && expanded) {
      expanded = false;
      return;
    }
    tab = next;
    expanded = true;
  }
</script>

<section
  bind:this={sheetEl}
  class="sheet"
  class:expanded
  class:peek={!expanded}
  use:shieldMapGestures
  aria-label="Game controls"
>
  <div class="tabs" role="tablist">
    {#each [
      { id: "action" as const, label: "Action" },
      { id: "log" as const, label: "Log" },
      { id: "players" as const, label: "Players" },
    ] as item (item.id)}
      <button
        type="button"
        role="tab"
        aria-selected={tab === item.id}
        class:active={tab === item.id}
        onclick={() => pickTab(item.id)}
      >
        {item.label}
      </button>
    {/each}
    <button
      type="button"
      class="expand-btn"
      aria-label={expanded ? "Collapse sheet" : "Expand sheet"}
      onclick={() => {
        expanded = !expanded;
      }}
    >
      {expanded ? "▾" : "▴"}
    </button>
  </div>

  <div class="body" bind:this={bodyEl}>
    {#if tab === "action"}
      {#if publicState.phase !== "game_over"}
        <Toast entries={toastEntries} />
        <p class="turn-line">
          Turn: <strong>{playerDisplayName(activePlayerId, publicState.players, names)}</strong>
          {#if myTurn}(your move){/if}
        </p>
        <ActionPanel
          gameState={publicState}
          {playerId}
          {myTurn}
          currentPlayerId={activePlayerId}
          {hasToken}
          showDiceInputs={false}
          bind:dieA
          bind:dieB
          {pickDice}
          {act}
          {onOpenDeed}
          {onOpenHowTo}
        />
      {:else}
        <p>Game over.</p>
      {/if}
    {:else if tab === "log"}
      <EventLog {events} {names} {aiPlayers} variant="drawer" />
    {:else}
      <PlayerCards
        gameState={publicState}
        viewerId={playerId}
        {deeds}
        compact={false}
        currentPlayerId={activePlayerId}
        {onOpenDeed}
      />
    {/if}
  </div>
</section>

<style>
  .sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 8;
    display: flex;
    flex-direction: column;
    background: var(--bos-bg-panel-solid);
    backdrop-filter: var(--bos-blur);
    border-top: 1px solid var(--bos-border);
    box-shadow: 0 -12px 36px rgba(0, 0, 0, 0.45);
    color: var(--bos-text);
    max-height: 85vh;
    transition: max-height 0.2s ease;
  }
  .sheet.peek {
    max-height: 11rem;
  }
  .sheet.expanded {
    max-height: 70vh;
  }
  .tabs {
    display: flex;
    gap: 0.25rem;
    padding: 0.35rem 0.5rem 0;
  }
  .tabs button {
    flex: 1;
    font: inherit;
    min-height: 2.5rem;
    border: 1px solid var(--bos-border);
    border-bottom: none;
    border-radius: var(--bos-radius-sm) var(--bos-radius-sm) 0 0;
    background: rgba(12, 20, 36, 0.72);
    color: var(--bos-text-muted);
    cursor: pointer;
  }
  .tabs button.active {
    background: var(--bos-bg-panel);
    color: var(--bos-neon-cyan);
    font-weight: 600;
    border-color: var(--bos-neon-cyan);
    box-shadow: 0 -2px 12px rgba(60, 242, 255, 0.2);
  }
  .expand-btn {
    flex: 0 0 2.5rem;
    max-width: 2.75rem;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.5rem 0.65rem 0.75rem;
  }
  .body :global(.log) {
    max-height: none;
    min-height: 0;
    border: none;
    padding: 0;
  }
  .turn-line {
    margin: 0 0 0.35rem;
    font-size: 0.82rem;
  }
</style>