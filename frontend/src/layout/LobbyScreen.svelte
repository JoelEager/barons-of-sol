<script lang="ts">
  import {
    FLARE_CARDS,
    FLARE_DECK_NAME,
    FUEL_DEPOT_NAME_PLURAL,
    FUEL_UNIT_NAME,
    GAME_TITLE,
    GITHUB_REPO_URL,
  } from "../config";
  import { describeLastPlayed, type RecentGame } from "../recentGames";
  import {
    lobbySeats,
    setSeatKind,
    type LobbySeat,
    type SeatKind,
  } from "../players/lobby";
  import { isSpectator, SPECTATOR_ID } from "../players/spectator";

  interface Props {
    gameId: string;
    playerId: string;
    hostCount: number;
    aiSeats: string[];
    hotseatSeats: string[];
    devFirstPlayer: string;
    devFlareCard: string;
    devStateText: string;
    allSeats: readonly string[];
    configuredSeats: LobbySeat[];
    busy: boolean;
    error: string;
    devToolsAvailable: boolean;
    recentGames: RecentGame[];
    onChangeSeat: (seat: string) => void;
    onResumeGame: () => void;
    onResumeRecent: (recent: RecentGame) => void;
    onHostGame: () => void;
    onSeedGame: (source: string) => void;
  }

  let {
    gameId = $bindable(),
    playerId,
    hostCount = $bindable(),
    aiSeats = $bindable(),
    hotseatSeats = $bindable(),
    devFirstPlayer = $bindable(),
    devFlareCard = $bindable(),
    devStateText = $bindable(),
    allSeats,
    configuredSeats,
    busy,
    error,
    devToolsAvailable,
    recentGames,
    onChangeSeat,
    onResumeGame,
    onResumeRecent,
    onHostGame,
    onSeedGame,
  }: Props = $props();

  let seedSource = $state("");

  const seatOptions = $derived(lobbySeats(allSeats, []));

  function changeSeat(seat: string) {
    onChangeSeat(seat);
  }

  function resumeGame() {
    onResumeGame();
  }

  function resumeRecent(recent: RecentGame) {
    onResumeRecent(recent);
  }

  function hostGame() {
    onHostGame();
  }
</script>

  <header class="hero">
    <div class="hero-title-row">
      <h1 class="bos-display">{GAME_TITLE}</h1>
      <div class="hero-actions">
        <a
        class="github-badge"
        href={GITHUB_REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="View {GAME_TITLE} on GitHub"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
          />
        </svg>
        <span>GitHub</span>
      </a>
      </div>
    </div>
    <p class="tagline">
      Become a space-age land baron in this turn-based, multiplayer real estate game.
      Circle the solar system buying deeds on planets, moons, and space stations,
      then charge rent to anyone who lands on them. Moving burns {FUEL_UNIT_NAME},
      refueled at docks and {FUEL_DEPOT_NAME_PLURAL}, and rolling doubles draws
      a {FLARE_DECK_NAME} card. Players who go bankrupt or get stuck due to low fuel 
      are eliminated, and the last player left wins.
    </p>
  </header>
  <section class="panel lobby">
    <h2>Join a game</h2>
    <div class="row">
      <label>
        Game code
        <input bind:value={gameId} autocomplete="off" />
      </label>
      <label>
        Seat
        <select
          value={playerId}
          onchange={(event) => changeSeat(event.currentTarget.value)}
        >
          <option value={SPECTATOR_ID}>Spectate</option>
          {#each seatOptions as seat (seat.id)}
            <option value={seat.id}>{seat.name}</option>
          {/each}
        </select>
      </label>
      <button type="button" disabled={busy || !gameId} onclick={resumeGame}>
        {isSpectator(playerId) ? "Watch" : "Join / resume"}
      </button>
    </div>
    {#if recentGames.length}
      <h3 class="recent-heading">Recent games</h3>
      <ul class="recent-games">
        {#each recentGames as recent (recent.gameId)}
          <li>
            <button
              type="button"
              class="recent-game"
              disabled={busy}
              onclick={() => void resumeRecent(recent)}
            >
              <span class="recent-seat">{recent.playerName || recent.playerId}</span>
              <span class="recent-meta">
                {recent.gameId} · {describeLastPlayed(recent.lastPlayedAt)}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="panel lobby">
    <h2>Start a game</h2>
    <div class="row">
      <label class="inline">
        Players
        <select bind:value={hostCount}>
          <option value={2}>2</option>
          <option value={3}>3</option>
          <option value={4}>4</option>
          <option value={5}>5</option>
          <option value={6}>6</option>
        </select>
      </label>
    </div>
    <fieldset class="seat-config">
      <legend>Seat types</legend>
      {#each configuredSeats as seat (seat.id)}
        <label class="inline">
          {seat.name}
          <select
            value={seat.kind}
            disabled={seat.id === allSeats[0]}
            onchange={(event) => {
              const next = setSeatKind(
                allSeats,
                aiSeats,
                hotseatSeats,
                seat.id,
                event.currentTarget.value as SeatKind,
              );
              aiSeats = next.aiSeats;
              hotseatSeats = next.hotseatSeats;
            }}
          >
            <option value="human">Human</option>
            <option value="ai">AI</option>
            <option value="hotseat">Hotseat</option>
          </select>
        </label>
      {/each}
      <p class="hint">
        The host remains human. Configure any or all other seats as AI. Hotseat players share a computer
        with the host. Players can change their name once the game starts.
      </p>
    </fieldset>
    {#if devToolsAvailable}
      <details class="dev-options">
        <summary>Dev options</summary>
        <div class="dev-options-fields">
          <label>
            First player
            <select bind:value={devFirstPlayer}>
              <option value="">Random</option>
              {#each configuredSeats as seat (seat.id)}
                <option value={seat.id}>{seat.name}</option>
              {/each}
            </select>
          </label>
          <label>
            Flare deck
            <select bind:value={devFlareCard}>
              <option value="">Shuffled</option>
              {#each Object.values(FLARE_CARDS) as card (card.id)}
                <option value={card.id}>{card.id} · {card.title}</option>
              {/each}
            </select>
          </label>
          <label class="seed-state">
            Seed state (JSON)
            <textarea
              bind:value={devStateText}
              rows="3"
              spellcheck="false"
              placeholder="Serialized state document"
            ></textarea>
          </label>
          <div class="row seed-prod-row">
            <label>
              Seed from prod
              <input
                bind:value={seedSource}
                autocomplete="off"
                spellcheck="false"
                placeholder="prod join link (…?game=code)"
              />
            </label>
            <button
              type="button"
              disabled={busy || !seedSource.trim()}
              onclick={() => onSeedGame(seedSource)}
            >
              Seed game
            </button>
          </div>
          <p class="hint">
            Copies a deployed game's current state into a local game with the
            same code; the flare deck is reshuffled.
          </p>
        </div>
      </details>
    {/if}
    <div class="row create-row">
      <button type="button" disabled={busy} onclick={hostGame}>Create game</button>
    <span class="hint">
      After you start the game, copy the join link from the menu to invite any other human players or spectators.
    </span>
    </div>
  </section>
  {#if error}<p class="error lobby-error">{error}</p>{/if}
  <p class="disclaimer">
    A fan project inspired by
    <a href="https://en.wikipedia.org/wiki/Solarquest" target="_blank" rel="noopener">SolarQuest</a>
    (1986). Not affiliated with or endorsed by the rights holders.
  </p>
  <p class="disclaimer sound-attribution">
    Sound credit: <a href="https://github.com/wyzowl/sfx-kit" target="_blank" rel="noopener">SFX Kit by Wyzowl</a>
  </p>

<style>
  .hero {
    margin-bottom: 0.75rem;
  }
  .hero-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .hero-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }
  .hero h1 {
    margin: 0;
    font-size: 1.35rem;
    font-family: var(--bos-font-display);
    background: var(--bos-chrome);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .github-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
    padding: 0.38rem 0.6rem;
    border: 1px solid var(--bos-border);
    border-radius: 999px;
    color: var(--bos-text-muted);
    background: var(--bos-bg-panel);
    font-size: 0.78rem;
    line-height: 1;
    text-decoration: none;
  }
  .github-badge:hover {
    color: var(--bos-neon-cyan);
    border-color: var(--bos-neon-cyan);
  }
  .github-badge svg {
    width: 1rem;
    height: 1rem;
    fill: currentColor;
  }
  .tagline {
    margin: 0.25rem 0 0;
    color: var(--bos-text-muted);
    font-size: 0.92rem;
    line-height: 1.35;
  }

  .panel {
    padding: 0.75rem;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-md);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
  }
  .lobby h2 {
    margin-top: 0;
  }
  .lobby + .lobby {
    margin-top: 0.75rem;
  }
  .recent-heading {
    margin: 0.9rem 0 0;
    font-size: 0.95rem;
  }
  .recent-games {
    list-style: none;
    margin: 0.4rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .recent-game {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.75rem;
    text-align: left;
    cursor: pointer;
  }
  .recent-seat {
    font-weight: 600;
  }
  .recent-meta {
    color: var(--bos-text-muted);
    font-size: 0.78rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lobby-error {
    margin-top: 0.5rem;
  }
  .disclaimer {
    margin: 0.75rem 0 0;
    color: var(--bos-text-muted);
    font-size: 0.78rem;
    line-height: 1.35;
    text-align: center;
  }
  .sound-attribution {
    margin-top: 0.25rem;
  }
  .disclaimer a {
    color: var(--bos-neon-cyan);
    text-decoration-color: rgba(60, 242, 255, 0.45);
  }
  .disclaimer a:hover {
    text-decoration-color: var(--bos-neon-cyan);
  }
  .seat-config {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
    margin: 1rem 0;
    padding: 0.65rem;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
  }
  .seat-config .hint {
    flex-basis: 100%;
  }
  .dev-options {
    margin: 0.75rem 0;
    font-size: 0.82rem;
  }
  .dev-options summary {
    cursor: pointer;
    color: var(--bos-text-muted);
  }
  .dev-options-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    margin-top: 0.5rem;
  }
  .dev-options .seed-state,
  .dev-options .seed-prod-row {
    flex-basis: 100%;
  }
  .dev-options .seed-prod-row {
    margin-top: 0;
    align-items: end;
  }
  .dev-options textarea {
    font: inherit;
    padding: 0.35rem 0.5rem;
    color-scheme: dark;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    resize: vertical;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: end;
    margin-top: 0.5rem;
  }
  .create-row {
    align-items: center;
  }
  .create-row .hint {
    margin: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    font-size: 0.85rem;
    gap: 0.15rem;
  }
  label.inline {
    flex-direction: row;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    font-size: 0.82rem;
  }
  input,
  select,
  button {
    font: inherit;
    padding: 0.35rem 0.5rem;
    color-scheme: dark;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
  }
  @media (max-width: 900px) {
    input,
    select,
    button {
      min-height: 2.5rem;
    }
  }

  .hint {
    font-size: 0.75rem;
    color: var(--bos-neon-cyan);
    margin: 0.25rem 0 0;
  }
  .error {
    font-size: 0.85rem;
    margin: 0;
  }

  .error {
    color: #ff8a8a;
  }
</style>
