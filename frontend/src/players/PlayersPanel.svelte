<script lang="ts">
  import { nodeLabel, placedStationCount } from "../actions/actions";
  import { playerShipColor } from "../board/boardLayout";
  import type { PlayerRow, PublicState } from "../api";
  import { CURRENCY_NAME, FUEL_DEPOT_NAME_PLURAL, FUEL_UNIT_NAME } from "../config";

  interface Props {
    state: PublicState;
    viewerId: string;
  }

  let { state, viewerId }: Props = $props();

  function placed(playerId: string): number {
    return placedStationCount(playerId, state.deeds);
  }
</script>

<section class="players">
  <h2>Players</h2>
  <ul>
    {#each state.players as player (player.id)}
      {@const isTurn = state.currentPlayerId === player.id}
      <li class:turn={isTurn} class:viewer={player.id === viewerId} class:eliminated={player.eliminated}>
        <span class="swatch" style={`background: ${playerShipColor(player.id)}`} aria-hidden="true"></span>
        <div class="body">
          <p class="name">
            {player.name}
            {#if isTurn && state.phase !== "game_over"}<span class="badge">turn</span>{/if}
            {#if player.is_ai}<span class="badge ai">AI</span>{/if}
            {#if player.id === viewerId}<span class="badge you">you</span>{/if}
          </p>
          {#if player.eliminated}
            <p class="meta">Eliminated</p>
          {:else}
            <p class="meta">
              {player.credits} {CURRENCY_NAME} · {player.fuel} {FUEL_UNIT_NAME} · {player.unplaced_stations} unplaced {FUEL_DEPOT_NAME_PLURAL} ·
              {placed(player.id)} placed
            </p>
            <p class="meta loc">At {nodeLabel(player.node_id)}</p>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</section>

<style>
  .players {
    margin: 0;
  }
  h2 {
    font-size: 1rem;
    margin: 0 0 0.5rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    gap: 0.5rem;
    padding: 0.5rem;
    border-radius: 0.5rem;
    background: #fff;
    border: 1px solid #e4e7ec;
  }
  li.turn {
    border-color: #6172f3;
    box-shadow: 0 0 0 1px #6172f3;
  }
  li.viewer {
    background: #f8f9fc;
  }
  li.eliminated {
    opacity: 0.55;
  }
  .swatch {
    width: 0.65rem;
    border-radius: 0.2rem;
    flex-shrink: 0;
  }
  .name {
    margin: 0;
    font-weight: 600;
    font-size: 0.9rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }
  .meta {
    margin: 0.15rem 0 0;
    font-size: 0.78rem;
    color: #475467;
  }
  .loc {
    font-family: ui-monospace, monospace;
    font-size: 0.72rem;
  }
  .badge {
    font-size: 0.65rem;
    font-weight: 600;
    text-transform: uppercase;
    padding: 0.1rem 0.35rem;
    border-radius: 0.25rem;
    background: #eef4ff;
    color: #3538cd;
  }
  .badge.you {
    background: #ecfdf3;
    color: #027a48;
  }
</style>