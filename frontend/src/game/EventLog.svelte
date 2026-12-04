<script lang="ts">
  import { nodeLabel } from "./actions";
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

  let previousPlayerNodes: Record<string, string> = {};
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
    const previousNode = previousPlayerNodes[event.player_id];
    if (event.kind === "moved" || event.kind === "flare_advance") {
      previousPlayerNodes[event.player_id] = event.node_id ?? "";
    }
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
        return `${who} drew Solar Flare: ${event.node_id ?? event.detail ?? "unknown card"}`;
      case "flare_advance": {
        const destination = nodeLabel(event.node_id ?? "?");
        const stayed = previousNode === event.node_id ? "; already there" : "";
        return `${who} advanced to ${destination}${stayed}; cost ${event.amount ?? 0} Fusion pellets`;
      }
      case "flare_discover":
        return `${who} discovered ${event.amount ?? 0} Credits`;
      case "flare_meteor":
        return event.amount === null || event.amount === undefined
          ? `${who} could not pay the meteor's fuel cost`
          : `${who} weathered a meteor; cost ${event.amount} Fusion pellets`;
      case "flare_fuel_short":
        return `${who} could not pay the Solar Flare's ${event.amount ?? 0}-pellet cost`;
      case "flare_lost_deed":
        return `${who} returned ${nodeLabel(event.node_id ?? "?")} to The Syndicate`;
      case "flare_won_deed":
        return `${who} claimed ${nodeLabel(event.node_id ?? "?")} from The Syndicate`;
      case "flare_stole_deed":
        return `${who} took ${nodeLabel(event.node_id ?? "?")} from ${label(event.other_id ?? "?")}`;
      case "flare_no_effect":
        return `${who}'s Solar Flare had no effect`;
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
        return `${who} rolled flare × move ${event.dice?.join(" + ") ?? "?"}; could not move`;
      case "flare_multiplier_choice":
        return `${who} rolled flare × move ${event.dice?.join(" + ") ?? "?"}; choose a landing`;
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
      case "ai_action":
        return `${who} (AI): ${event.detail?.replaceAll("_", " ") ?? "acted"}`;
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