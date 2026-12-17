<script lang="ts">
  import { tick } from "svelte";
  import { trapTabKey } from "../deeds/deedCardA11y";
  import type { PublicState } from "../api";
  import { FUEL_DEPOT_NAME_PLURAL } from "../config";
  import { findPlayer } from "../players/playerRows";
  import {
    DEED_NODES,
    LANDABLE_NODES,
    currentTurnPlayerHasShip,
    deedSupportsStation,
    grantDeedArgs,
    placeShipArgs,
    tuneSeatArgs,
  } from "./devTools";

  interface Props {
    open: boolean;
    busy: boolean;
    gameState: PublicState;
    version: number;
    playerId: string;
    diceOverride: boolean;
    dieA: number;
    dieB: number;
    onDiceOverride: (on: boolean) => void;
    onSwitchSeat: (seat: string) => void;
    act: (action: string, args?: Record<string, unknown>) => void;
    onClose: () => void;
    onPreviewShipBreakup: () => void;
  }

  let {
    open,
    busy,
    gameState,
    version,
    playerId,
    diceOverride,
    dieA = $bindable(),
    dieB = $bindable(),
    onDiceOverride,
    onSwitchSeat,
    act,
    onClose,
    onPreviewShipBreakup,
  }: Props = $props();

  let panelEl: HTMLDivElement | undefined = $state();
  let returnFocusEl: HTMLElement | null = null;

  let tuneSeat = $state("");
  let tuneCredits = $state("");
  let tuneFuel = $state("");
  let tuneStations = $state("");
  let tuneNode = $state("");
  let shipNode = $state("");
  let shipFuel = $state("");
  let deedNode = $state("");
  let deedOwner = $state("");
  let deedStation = $state(false);

  const players = $derived(gameState.players);
  const humanSeats = $derived(players.filter((player) => !player.is_ai));
  const currentName = $derived(
    findPlayer(players, gameState.currentPlayerId)?.name ?? gameState.currentPlayerId,
  );

  const tuneReady = $derived(
    Object.keys(
      tuneSeatArgs({
        playerId: tuneSeat,
        credits: tuneCredits,
        fuel: tuneFuel,
        unplacedStations: tuneStations,
        nodeId: tuneNode,
      }),
    ).length > 0,
  );
  const shipReady = $derived(placeShipArgs(shipNode, shipFuel) !== null);
  const deedReady = $derived(deedNode !== "");
  const deedIsBody = $derived(deedSupportsStation(deedNode));
  const breakupPreviewReady = $derived(currentTurnPlayerHasShip(gameState));

  function onKeydown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (panelEl) trapTabKey(event, panelEl);
  }

  $effect(() => {
    if (!open) return;
    returnFocusEl = document.activeElement as HTMLElement | null;
    void tick().then(() => {
      panelEl?.querySelector<HTMLElement>("button.close-btn")?.focus();
    });
    return () => {
      returnFocusEl?.focus?.();
      returnFocusEl = null;
    };
  });

  function submitTune() {
    const args = tuneSeatArgs({
      playerId: tuneSeat,
      credits: tuneCredits,
      fuel: tuneFuel,
      unplacedStations: tuneStations,
      nodeId: tuneNode,
    });
    if (Object.keys(args).length) act("dev_tune_seat", args);
  }

  function submitShip() {
    const args = placeShipArgs(shipNode, shipFuel);
    if (args) act("dev_place_ship", args);
  }

  function submitDeed() {
    const args = grantDeedArgs(deedNode, deedOwner, deedStation && deedIsBody);
    if (args) act("dev_grant_deed", args);
  }

  function triggerBreakupPreview() {
    onClose();
    onPreviewShipBreakup();
  }
</script>

<svelte:window onkeydown={open ? onKeydown : undefined} />

{#if open}
  <button
    type="button"
    class="backdrop"
    aria-label="Close dev tools"
    onclick={onClose}
  ></button>
  <div
    bind:this={panelEl}
    class="sheet bos-panel bos-scroll"
    role="dialog"
    aria-modal="true"
    aria-labelledby="devtools-title"
  >
    <header class="sheet-head">
      <h2 id="devtools-title" class="bos-display">Dev Tools</h2>
      <button type="button" class="close-btn bos-btn" onclick={onClose} aria-label="Close dev tools">
        ✕
      </button>
    </header>
    <div class="sheet-body bos-scroll-body">
      <p class="meta">
        v{version} · <code>{gameState.phase}</code>
      </p>

      <section class="block" aria-labelledby="devtools-seat">
        <h3 id="devtools-seat">Seat &amp; dice</h3>
        <div class="fields">
          <label>
            Local test seat
            <select
              value={playerId}
              disabled={busy}
              onchange={(event) => {
                onSwitchSeat(event.currentTarget.value);
              }}
            >
              {#each humanSeats as row (row.id)}
                <option value={row.id}>{row.name} ({row.id})</option>
              {/each}
            </select>
          </label>
          <label class="inline">
            <input
              type="checkbox"
              checked={diceOverride}
              onchange={(event) =>
                onDiceOverride((event.currentTarget as HTMLInputElement).checked)}
            />
            Dice override
          </label>
        </div>
        {#if diceOverride}
          <div class="fields dice-row">
            <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
            <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
          </div>
          <p class="hint">Applies to the next roll only, then turns itself off.</p>
        {/if}
      </section>

      <section class="block" aria-labelledby="devtools-tune">
        <h3 id="devtools-tune">Tune seat</h3>
        <div class="fields">
          <label>
            Seat
            <select bind:value={tuneSeat}>
              <option value="">current player ({currentName})</option>
              {#each players as player (player.id)}
                <option value={player.id}>{player.name} ({player.id})</option>
              {/each}
            </select>
          </label>
          <label>
            Credits
            <input type="number" min="0" placeholder="unchanged" bind:value={tuneCredits} />
          </label>
          <label>
            Fuel
            <input type="number" min="0" placeholder="unchanged" bind:value={tuneFuel} />
          </label>
          <label>
            {FUEL_DEPOT_NAME_PLURAL}
            <input type="number" min="0" placeholder="unchanged" bind:value={tuneStations} />
          </label>
          <label>
            Node
            <select bind:value={tuneNode}>
              <option value="">unchanged</option>
              {#each LANDABLE_NODES as node (node.id)}
                <option value={node.id}>{node.id}</option>
              {/each}
            </select>
          </label>
        </div>
        <button type="button" class="apply" disabled={busy || !tuneReady} onclick={submitTune}>
          Apply
        </button>
      </section>

      <section class="block" aria-labelledby="devtools-preview">
        <h3 id="devtools-preview">Animation preview</h3>
        <p class="hint">
          Plays the ship breakup on the current turn's seat locally; game state is unchanged.
        </p>
        <button
          type="button"
          class="apply"
          disabled={busy || !breakupPreviewReady}
          onclick={triggerBreakupPreview}
        >
          Preview ship breakup
        </button>
      </section>

      <section class="block" aria-labelledby="devtools-ship">
        <h3 id="devtools-ship">Place ship</h3>
        <p class="hint">Teleports the current player's ship and resets the turn to pre-roll.</p>
        <div class="fields">
          <label>
            Node
            <select bind:value={shipNode}>
              <option value="">pick a node</option>
              {#each LANDABLE_NODES as node (node.id)}
                <option value={node.id}>{node.id}</option>
              {/each}
            </select>
          </label>
          <label>
            Fuel
            <input type="number" min="0" bind:value={shipFuel} />
          </label>
        </div>
        <button type="button" class="apply" disabled={busy || !shipReady} onclick={submitShip}>
          Place ship
        </button>
      </section>

      <section class="block" aria-labelledby="devtools-deed">
        <h3 id="devtools-deed">Grant deed</h3>
        <div class="fields">
          <label>
            Deed
            <select bind:value={deedNode}>
              <option value="">pick a deed</option>
              {#each DEED_NODES as node (node.id)}
                <option value={node.id}>{node.id}</option>
              {/each}
            </select>
          </label>
          <label>
            Owner
            <select bind:value={deedOwner}>
              <option value="">current player</option>
              {#each players as player (player.id)}
                <option value={player.id}>{player.name} ({player.id})</option>
              {/each}
            </select>
          </label>
          <label class="inline">
            <input
              type="checkbox"
              checked={deedStation && deedIsBody}
              disabled={!deedIsBody}
              onchange={(event) => {
                deedStation = event.currentTarget.checked;
              }}
            />
            Station built
          </label>
        </div>
        <button type="button" class="apply" disabled={busy || !deedReady} onclick={submitDeed}>
          Grant deed
        </button>
      </section>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 28;
    border: none;
    padding: 0;
    margin: 0;
    background: rgba(4, 8, 16, 0.55);
    cursor: default;
  }
  .sheet {
    position: fixed;
    z-index: 29;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(28rem, calc(100vw - 1.25rem));
    max-height: min(94dvh, 46rem);
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem 0.5rem;
    border-bottom: 1px solid var(--bos-border);
  }
  .sheet-head h2 {
    margin: 0;
    font-size: 1rem;
  }
  .close-btn {
    min-width: 2.25rem;
    min-height: 2.25rem;
    padding: 0;
    line-height: 1;
    flex-shrink: 0;
  }
  .sheet-body {
    padding: 0.65rem 0.85rem 0.85rem;
    font-size: 0.85rem;
    line-height: 1.45;
  }
  .meta {
    margin: 0;
    color: var(--bos-text-muted);
    font-size: 0.78rem;
  }
  .block + .block {
    margin-top: 0.9rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--bos-border);
  }
  .block {
    margin-top: 0.9rem;
  }
  .block h3 {
    margin: 0 0 0.4rem;
    font-size: 0.92rem;
    color: var(--bos-neon-cyan);
  }
  .hint {
    margin: 0.4rem 0 0;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.5rem 0.75rem;
    align-items: end;
  }
  .dice-row {
    margin-top: 0.5rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
    min-width: 0;
  }
  label.inline {
    flex-direction: row;
    align-items: center;
    min-height: 2.5rem;
    color: var(--bos-text);
  }
  select,
  input[type="number"] {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: 2.5rem;
    padding: 0.35rem 0.5rem;
    color-scheme: dark;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    font: inherit;
  }
  .apply {
    margin-top: 0.55rem;
    font-size: 0.8rem;
    padding: 0.35rem 0.6rem;
    min-height: 2.5rem;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    cursor: pointer;
  }
  .apply:disabled {
    color: var(--bos-text-muted);
    cursor: default;
  }
  @media (max-width: 40rem) {
    .sheet {
      left: 0;
      right: 0;
      top: auto;
      bottom: 0;
      transform: none;
      width: auto;
      max-height: min(92dvh, 46rem);
      border-radius: var(--bos-radius-lg) var(--bos-radius-lg) 0 0;
    }
  }
</style>
