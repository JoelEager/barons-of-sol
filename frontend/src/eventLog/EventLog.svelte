<script lang="ts">
  import { playerShipColor } from "../board/boardLayout";
  import { shouldScrollToNewEvents } from "./eventLogScroll";
  import {
    describeEvent,
    groupEventsIntoTurns,
    turnShouldStartExpanded,
    type GameEvent,
  } from "./eventLogModel";

  interface Props {
    events: GameEvent[];
    names: Record<string, string>;
    aiPlayers?: Record<string, boolean>;
    variant?: "default" | "drawer";
  }

  let { events, names, aiPlayers = {}, variant = "default" }: Props = $props();

  let logRoot: HTMLElement | undefined = $state();
  let previousEventCount = 0;

  const grouped = $derived(groupEventsIntoTurns(events));

  const labels = $derived({
    playerName: (id: string) => names[id] ?? id,
    isAi: (id: string) => Boolean(aiPlayers[id]),
  });

  $effect(() => {
    const count = events.length;
    if (!logRoot || !shouldScrollToNewEvents(previousEventCount, count)) {
      previousEventCount = count;
      return;
    }
    previousEventCount = count;
    logRoot.scrollTop = logRoot.scrollHeight;
  });

  function formatDice(dice: number[] | null): string | null {
    if (!dice || dice.length === 0) return null;
    return dice.join(" + ");
  }
</script>

<section class="log bos-scroll" class:drawer={variant === "drawer"}>
  <div class="log-body bos-scroll-body" bind:this={logRoot}>
  <h3 class="bos-display">Event log</h3>
  <div class="turns">
    {#if grouped.preamble.length > 0}
      <ul class="standalone">
        {#each grouped.preamble as row (row.logIndex)}
          <li>{describeEvent(row.event, labels, events, row.logIndex)}</li>
        {/each}
      </ul>
    {/if}

    {#each grouped.turns as turn, turnIndex (turnIndex)}
      {@const expanded = turnShouldStartExpanded(
        turnIndex,
        grouped.turns.length,
        turn.complete,
      )}
      {@const accent = playerShipColor(turn.playerId)}
      <details class="turn" open={expanded} style={`--turn-accent: ${accent}`}>
        <summary class="turn-head">
          <span class="swatch" style={`background: ${accent}`} aria-hidden="true"></span>
          <span class="turn-title">
            <strong>{names[turn.playerId] ?? turn.playerId}</strong>
            {#if aiPlayers[turn.playerId]}
              <span class="badge ai">AI</span>
            {/if}
            {#if formatDice(turn.dice)}
              <span class="dice">🎲 {formatDice(turn.dice)}</span>
            {/if}
          </span>
          <span class="turn-summary">{turn.summary}</span>
        </summary>
        <ol class="turn-events">
          {#each turn.events as row (row.logIndex)}
            <li>{describeEvent(row.event, labels, events, row.logIndex)}</li>
          {/each}
        </ol>
      </details>
    {/each}

    {#if grouped.postscript.length > 0}
      <ul class="standalone">
        {#each grouped.postscript as row (row.logIndex)}
          <li>{describeEvent(row.event, labels, events, row.logIndex)}</li>
        {/each}
      </ul>
    {/if}
  </div>
  </div>
</section>

<style>
  .log {
    margin: 0;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-md);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    color: var(--bos-text);
    flex-shrink: 0;
    min-height: 7.5rem;
    max-height: 16rem;
  }
  .log-body {
    padding: 0.75rem 1rem;
  }
  h3 {
    background: var(--bos-chrome);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    font-size: 0.8rem;
  }
  .log.drawer {
    box-sizing: border-box;
    height: 100%;
    max-height: none;
    border: none;
    border-radius: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  h3 {
    margin: 0 0 0.5rem;
  }
  .turns {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .standalone {
    margin: 0;
    padding: 0;
    font-size: 0.85rem;
    line-height: 1.45;
    list-style-type: none;
  }
  .turn {
    border-left: 3px solid var(--turn-accent, #98a2b3);
    padding-left: 0.5rem;
    font-size: 0.85rem;
    line-height: 1.45;
  }
  .turn-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem 0.5rem;
    cursor: pointer;
    list-style: none;
  }
  .turn-head::-webkit-details-marker {
    display: none;
  }
  .swatch {
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 999px;
    flex-shrink: 0;
    align-self: center;
  }
  .turn-title {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .turn-summary {
    flex: 1 1 100%;
    color: var(--bos-text-muted);
    font-size: 0.8rem;
    margin-left: 1.15rem;
  }
  @media (min-width: 40rem) {
    .turn-summary {
      flex: 1 1 auto;
      margin-left: 0;
    }
  }
  .badge.ai {
    font-size: 0.65rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    padding: 0.1rem 0.35rem;
    border-radius: 0.25rem;
    background: rgba(255, 62, 207, 0.15);
    color: var(--bos-neon-magenta);
    border: 1px solid rgba(255, 62, 207, 0.35);
  }
  .dice {
    font-size: 0.8rem;
    color: var(--bos-neon-cyan);
    font-weight: normal;
    font-variant-numeric: tabular-nums;
  }
  .turn-events {
    margin: 0.35rem 0 0;
    padding-left: 1.25rem;
  }
</style>