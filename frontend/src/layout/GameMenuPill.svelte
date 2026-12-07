<script lang="ts">
  import { shieldMapGestures } from "./panelGesture";
  import type { PlayerRow } from "../api";
  import { isSpectator } from "../players/spectator";
  import { GAME_TITLE } from "../config";

  interface Props {
    gameId: string;
    version: number;
    phase: string;
    joinUrl: string;
    copyHint: string;
    busy: boolean;
    token: string;
    playerId: string;
    playerName: string;
    devDiceAvailable: boolean;
    diceOverride: boolean;
    dieA: number;
    dieB: number;
    humanSeats: PlayerRow[];
    onCopyLink: () => void;
    onQuit: () => void;
    onRename: (name: string) => void;
    onSwitchSeat: (seat: string) => void;
    onDiceOverride: (on: boolean) => void;
    soundEnabled: boolean;
    soundVolume: number;
    onSoundEnabled: (enabled: boolean) => void;
    onSoundVolume: (volume: number) => void;
    onOpenHowTo?: () => void;
  }

  let {
    gameId,
    version,
    phase,
    joinUrl,
    copyHint,
    busy,
    token,
    playerId,
    playerName,
    devDiceAvailable,
    diceOverride,
    dieA = $bindable(),
    dieB = $bindable(),
    humanSeats,
    onCopyLink,
    onQuit,
    onRename,
    onSwitchSeat,
    onDiceOverride,
    soundEnabled,
    soundVolume,
    onSoundEnabled,
    onSoundVolume,
    onOpenHowTo,
  }: Props = $props();

  let menuOpen = $state(false);
  let nameDraft = $state("");

  function close() {
    menuOpen = false;
  }

  function submitRename(event: SubmitEvent) {
    event.preventDefault();
    const name = nameDraft.trim();
    if (!name || name === playerName || busy) return;
    onRename(name);
    close();
  }
</script>

<div class="menu-wrap" use:shieldMapGestures>
  <div class="pill">
    <button
      type="button"
      class="pill-main"
      aria-expanded={menuOpen}
      aria-haspopup="true"
      onclick={() => {
        menuOpen = !menuOpen;
        if (menuOpen) nameDraft = playerName;
      }}
    >
      <span class="title bos-display">{GAME_TITLE}</span>
      <span class="code">{gameId}</span>
    </button>
    {#if onOpenHowTo}
      <button type="button" class="help-btn" aria-label="How to play" onclick={() => onOpenHowTo()}>?</button>
    {/if}
    <button
      type="button"
      class="pill-menu"
      aria-expanded={menuOpen}
      aria-haspopup="true"
      aria-label="Game menu"
      onclick={() => {
        menuOpen = !menuOpen;
        if (menuOpen) nameDraft = playerName;
      }}
    >
      <span class="menu-icon" aria-hidden="true">☰</span>
    </button>
  </div>
  {#if menuOpen}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="backdrop" onclick={close} role="presentation"></div>
    <div class="dropdown">
      {#if devDiceAvailable}
        <p class="meta">v{version} · <code>{phase}</code></p>
      {/if}
      <div class="actions">
        {#if onOpenHowTo}
          <button type="button" class="small" onclick={() => { onOpenHowTo(); close(); }}>How to play</button>
        {/if}
        <button type="button" class="small" onclick={() => { onCopyLink(); }}>Copy join link</button>
        <button type="button" class="small" disabled={busy} onclick={() => { onQuit(); close(); }}
          >Quit game</button
        >
      </div>
      {#if copyHint}<p class="hint">{copyHint}</p>{/if}
      {#if token}
        <form class="name-controls" onsubmit={submitRename}>
          <label for="seat-name-input">Display name</label>
          <div class="name-row">
            <input
              id="seat-name-input"
              type="text"
              bind:value={nameDraft}
              maxlength="40"
              autocomplete="off"
            />
            <button
              type="submit"
              class="small icon-btn"
              aria-label="Save name"
              title="Save name"
              disabled={busy || !nameDraft.trim() || nameDraft.trim() === playerName}
            >✓</button>
          </div>
        </form>
      {/if}
      <div class="sound-controls">
        <label class="inline">
          <input
            type="checkbox"
            checked={soundEnabled}
            onchange={(event) => onSoundEnabled((event.currentTarget as HTMLInputElement).checked)}
          />
          Sound effects
        </label>
        <label class="volume-control">
          Volume
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={soundVolume}
            disabled={!soundEnabled}
            aria-label="Sound effect volume"
            oninput={(event) => onSoundVolume(Number((event.currentTarget as HTMLInputElement).value))}
          />
        </label>
      </div>
      {#if !token}
        <p class="warn">
          {#if isSpectator(playerId)}
            Spectating — quit and pick a seat to play.
          {:else}
            Join as {playerId} to take actions for this seat.
          {/if}
        </p>
      {/if}
      {#if devDiceAvailable}
        <div class="dev">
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
            Dev dice override
          </label>
          {#if diceOverride}
            <h4 class="dev-dice">Dice override</h4>
            <div class="dice-row">
              <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
              <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .menu-wrap {
    position: relative;
    z-index: 6;
  }
  .pill {
    display: inline-flex;
    align-items: stretch;
    max-width: min(92vw, 18rem);
    border-radius: 999px;
    border: 1px solid var(--bos-border);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
    min-height: 2.5rem;
    overflow: hidden;
  }
  .pill-main,
  .pill-menu {
    border: none;
    background: transparent;
    cursor: pointer;
    font: inherit;
    color: inherit;
    min-height: 2.5rem;
    display: inline-flex;
    align-items: center;
  }
  .pill-main {
    flex: 1;
    min-width: 0;
    gap: 0.45rem;
    padding: 0.35rem 0.35rem 0.35rem 0.65rem;
    text-align: left;
  }
  .pill-menu {
    padding: 0.35rem 0.65rem 0.35rem 0.25rem;
    flex-shrink: 0;
  }
  .pill-main:focus-visible,
  .pill-menu:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: -2px;
  }
  .title {
    font-size: 0.68rem;
    background: var(--bos-chrome);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .code {
    flex: 1;
    min-width: 0;
    font-size: 0.72rem;
    color: var(--bos-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .help-btn {
    align-self: center;
    flex-shrink: 0;
    width: 1.65rem;
    height: 1.65rem;
    margin: 0 0.15rem;
    padding: 0;
    border-radius: 999px;
    border: 1px solid var(--bos-border);
    background: rgba(12, 20, 36, 0.92);
    color: var(--bos-neon-cyan);
    font-weight: 700;
    font-size: 0.85rem;
    line-height: 1;
    cursor: pointer;
  }
  .help-btn:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .menu-icon {
    flex-shrink: 0;
    font-size: 1rem;
    color: var(--bos-neon-cyan);
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 5;
  }
  .dropdown {
    position: absolute;
    top: calc(100% + 0.35rem);
    left: 0;
    z-index: 7;
    min-width: 14rem;
    max-width: min(92vw, 20rem);
    max-height: min(70vh, 24rem);
    overflow-y: auto;
    padding: 0.65rem;
    border-radius: var(--bos-radius-bevel);
    border: 1px solid var(--bos-border);
    background: var(--bos-bg-panel-solid);
    backdrop-filter: var(--bos-blur);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
  }
  .meta {
    margin: 0 0 0.35rem;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .small {
    font-size: 0.78rem;
    padding: 0.35rem 0.5rem;
    min-height: 2.5rem;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    cursor: pointer;
  }
  .hint {
    font-size: 0.72rem;
    color: var(--bos-neon-cyan);
    margin: 0.35rem 0 0;
  }
  .warn {
    font-size: 0.75rem;
    color: var(--bos-accent);
    margin: 0.35rem 0;
  }
  .sound-controls,
  .name-controls {
    margin-top: 0.55rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--bos-border);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.78rem;
  }
  .name-row {
    display: flex;
    gap: 0.35rem;
  }
  .name-row input {
    flex: 1;
    min-width: 0;
  }
  .name-row .icon-btn {
    width: 2.5rem;
    padding: 0;
    flex-shrink: 0;
    font-size: 1rem;
    line-height: 1;
    color: var(--bos-neon-cyan);
  }
  .name-row .icon-btn:disabled {
    color: var(--bos-text-muted);
  }
  .volume-control {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 0.5rem;
    color: var(--bos-text-muted);
  }
  .volume-control input[type="range"] {
    width: 100%;
    accent-color: var(--bos-neon-cyan);
  }
  .dev {
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--bos-border);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: 0.78rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    color: var(--bos-text-muted);
  }
  label.inline {
    flex-direction: row;
    align-items: center;
    color: var(--bos-text);
  }
  select,
  input[type="number"],
  input[type="text"] {
    color-scheme: dark;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    min-height: 2.5rem;
  }
  .dev-dice {
    margin: 0.25rem 0 0;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
  }
  .dice-row {
    display: flex;
    gap: 0.5rem;
  }
</style>