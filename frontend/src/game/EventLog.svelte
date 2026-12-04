<script lang="ts">
  import { shouldScrollToNewEvents } from "./eventLogScroll";

  interface GameEvent {
    kind: string;
    player_id: string;
    node_id?: string | null;
    amount?: number | null;
    other_id?: string | null;
    dice?: number[] | null;
    detail?: string | null;
  }

  interface Props {
    events: GameEvent[];
    names: Record<string, string>;
  }

  let { events, names }: Props = $props();

  let logRoot: HTMLElement | undefined = $state();
  let previousEventCount = 0;

  $effect(() => {
    const count = events.length;
    if (!logRoot || !shouldScrollToNewEvents(previousEventCount, count)) {
      previousEventCount = count;
      return;
    }
    previousEventCount = count;
    logRoot.scrollTop = logRoot.scrollHeight;
  });

  function label(id: string): string {
    return names[id] ?? id;
  }

  function describe(event: GameEvent): string {
    const who = label(event.player_id);
    switch (event.kind) {
      case "game_started":
        return "Game started";
      case "moved":
        return `${who} rolled ${event.dice?.join(" + ") ?? "?"}; moved to ${event.node_id ?? "?"}`;
      case "choose_move":
        return `${who} rolled ${event.dice?.join(" + ") ?? "?"}; choose a landing`;
      case "stayed":
        return `${who} rolled ${event.dice?.join(" + ") ?? "?"}; stayed at ${event.node_id ?? "?"}`;
      case "solar_flare":
        return `${who} rolled doubles ${event.dice?.join(" + ") ?? ""}`.trim();
      case "flare_drawn":
        return `${who} drew a Solar Flare card`;
      case "flare_discover":
        return `${who} discovered ${event.amount ?? 0} Credits`;
      case "rent_paid":
        return `${who} paid ${event.amount ?? 0} Credits rent to ${label(event.other_id ?? "?")}`;
      case "debt":
        return `${who} owes ${event.amount ?? 0} Credits to ${label(event.other_id ?? "?")}`;
      case "debt_paid":
        return `${who} settled a debt of ${event.amount ?? 0} Credits`;
      case "bankrupt":
        return `${who} declared bankruptcy`;
      case "refueled":
        return `${who} bought ${event.amount ?? 0} pellet(s) for ${event.detail ?? "?"} Credits`;
      case "bought_stations":
        return `${who} bought fuel-station token(s)`;
      case "bought":
        return `${who} bought ${event.node_id ?? "a deed"} for ${event.amount ?? 0}`;
      case "eliminated":
        return `${who} was eliminated (${event.detail ?? "out"})`;
      case "game_over":
        return `${label(event.player_id)} wins`;
      case "turn_ended":
        return `Turn → ${label(event.other_id ?? "?")}`;
      case "auto_roll":
        return `${who} auto-rolled ${event.dice?.join(" + ") ?? ""}`.trim();
      case "flare_multiplier_stay":
      case "flare_multiplier_choice":
        return `${who} rolled flare × move ${event.dice?.join(" + ") ?? "?"}`;
      case "auto_land":
        return `${who} auto-landed on ${event.node_id ?? "?"}`;
      case "auto_flare_draw":
        return `${who} auto-drew Solar Flare`;
      case "auto_flare_roll":
        return `${who} auto-rolled flare × move ${event.dice?.join(" + ") ?? ""}`.trim();
      case "auto_end_turn":
        return `${who} auto-ended turn`;
      case "auto_cap":
        return `Auto-roll paused (${event.detail ?? "step cap"})`;
      default:
        return `${who}: ${event.kind}`;
    }
  }
</script>

<section class="log" bind:this={logRoot}>
  <h3>Event log</h3>
  <ol>
    {#each events as event, index (index)}
      <li>{describe(event)}</li>
    {/each}
  </ol>
</section>

<style>
  .log {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.75rem;
    background: #fff;
    flex-shrink: 0;
    min-height: 7.5rem;
    max-height: 16rem;
    overflow-y: auto;
  }
  h3 {
    margin: 0 0 0.5rem;
    font-size: 0.95rem;
  }
  ol {
    margin: 0;
    padding-left: 1.25rem;
    font-size: 0.85rem;
    line-height: 1.45;
  }
</style>