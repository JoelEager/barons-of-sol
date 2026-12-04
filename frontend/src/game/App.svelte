<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import ActionPanel from "./ActionPanel.svelte";
  import BoardMap from "./BoardMap.svelte";
  import EventLog from "./EventLog.svelte";
  import DeedHoldings from "./DeedHoldings.svelte";
  import PlayersPanel from "./PlayersPanel.svelte";
  import { clearSession, loadSession, saveSession } from "./session";
  import { activateSeat, clearGameFromUrl, saveHostSeatTokens, syncSeatInUrl } from "./seatSwitch";
  import { aiSeatIds, lobbySeats, setSeatAi } from "./lobby";
  import { shouldPollGame } from "./polling";
  import {
    createGame,
    fetchConfig,
    fetchGame,
    joinGame,
    sendAction,
    type GameSnapshot,
  } from "./api";

  const LAST_SEAT_KEY = "barons-of-sol-last-seat";
  const DICE_OVERRIDE_KEY = "barons-dev-dice";

  const ALL_SEATS = ["ada", "bea", "cy", "dee"] as const;

  let gameId = $state("");
  let playerId = $state("ada");
  let token = $state("");
  let snapshot = $state<GameSnapshot | null>(null);
  let error = $state("");
  let busy = $state(false);
  let dieA = $state(1);
  let dieB = $state(1);
  let hostCount = $state(2);
  let aiSeats = $state<string[]>([]);
  let devDiceAvailable = $state(false);
  let diceOverride = $state(false);
  let copyHint = $state("");
  let refreshFailed = $state(false);
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  const nameMap = $derived(
    Object.fromEntries(
      (snapshot?.state.players ?? []).map((row) => [row.id, row.name] as const),
    ),
  );

  const configuredSeats = $derived(lobbySeats(ALL_SEATS.slice(0, hostCount), aiSeats));

  const humanSeats = $derived(
    (snapshot?.state.players ?? []).filter((player) => !player.is_ai),
  );

  const joinUrl = $derived.by(() => {
    if (!gameId || typeof window === "undefined") return "";
    const url = new URL(window.location.href);
    url.searchParams.set("game", gameId);
    url.searchParams.set("seat", playerId);
    return url.toString();
  });

  const winner = $derived.by(() => {
    if (snapshot?.state.phase !== "game_over" || !snapshot?.state.players) return null;
    const alive = snapshot.state.players.filter((p) => !p.eliminated);
    return alive.length === 1 ? alive[0] : null;
  });

  const landingChoices = $derived.by(() => {
    if (!snapshot || snapshot.state.phase !== "choose_move") return [];
    const pending = snapshot.state.pending;
    if (pending?.kind === "choose_move" && Array.isArray(pending.destinations)) {
      return pending.destinations as string[];
    }
    return [];
  });

  function restoreSession() {
    try {
      const saved = JSON.parse(localStorage.getItem(LAST_SEAT_KEY) ?? "null") as {
        gameId?: string;
        playerId?: string;
      } | null;
      if (saved?.gameId && saved?.playerId) {
        gameId = saved.gameId;
        playerId = saved.playerId;
      }
      diceOverride = localStorage.getItem(DICE_OVERRIDE_KEY) === "1";
    } catch {
      diceOverride = false;
    }
    if (gameId && playerId) {
      token = loadSession(localStorage, gameId, playerId)?.token ?? "";
    }
  }

  function readQuery() {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const gid = params.get("game");
    const seat = params.get("seat");
    if (gid) gameId = gid;
    if (seat) playerId = seat;
  }

  function persistSession() {
    try {
      saveSession(localStorage, { gameId, playerId, token });
      localStorage.setItem(LAST_SEAT_KEY, JSON.stringify({ gameId, playerId }));
    } catch {
      // The in-memory credentials still work when browser storage is blocked.
    }
  }

  function changeSeat(seat: string) {
    if (seat === playerId) return;
    playerId = seat;
    token = gameId ? loadSession(localStorage, gameId, seat)?.token ?? "" : "";
    error = "";
    syncSeatInUrl(seat);
  }

  async function switchLocalSeat(seat: string) {
    if (!devDiceAvailable || !gameId || seat === playerId) return;
    busy = true;
    error = "";
    try {
      playerId = seat;
      token = await activateSeat(localStorage, gameId, seat, joinGame);
      persistSession();
      syncSeatInUrl(seat);
    } catch (err) {
      token = loadSession(localStorage, gameId, seat)?.token ?? "";
      error = err instanceof Error ? err.message : "seat switch failed";
    } finally {
      busy = false;
    }
  }

  function setDiceOverride(on: boolean) {
    diceOverride = on;
    localStorage.setItem(DICE_OVERRIDE_KEY, on ? "1" : "0");
  }

  function pickDice(): [number, number] {
    if (devDiceAvailable && diceOverride) return [dieA, dieB];
    return [
      1 + Math.floor(Math.random() * 6),
      1 + Math.floor(Math.random() * 6),
    ];
  }

  async function refresh() {
    const requestedGame = gameId;
    const requestedSeat = playerId;
    if (!requestedGame) return;
    try {
      const next = await fetchGame(requestedGame);
      // A seat switch or quit while pending must not restore stale state.
      if (gameId !== requestedGame || playerId !== requestedSeat) return;
      snapshot = next;
      if (snapshot.state.players.find((player) => player.id === playerId)?.is_ai) {
        playerId = snapshot.state.players.find((player) => !player.is_ai)?.id ?? playerId;
        token = "";
        syncSeatInUrl(playerId);
      }
      error = "";
      refreshFailed = false;
    } catch (err) {
      if (gameId === requestedGame && playerId === requestedSeat) {
        error = err instanceof Error ? err.message : "poll failed";
        refreshFailed = true;
      }
    }
  }

  function startPoll() {
    stopPoll();
    pollTimer = setInterval(() => {
      void refresh();
    }, 2000);
  }

  function stopPoll() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = undefined;
  }

  function quitGame() {
    stopPoll();
    clearSession(localStorage, gameId, playerId);
    try {
      localStorage.removeItem(LAST_SEAT_KEY);
    } catch {
      // The lobby can still be reset when browser storage is blocked.
    }
    snapshot = null;
    token = "";
    gameId = "";
    error = "";
    copyHint = "";
    refreshFailed = false;
    clearGameFromUrl();
  }

  async function copyJoinLink() {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      copyHint = "Link copied";
    } catch {
      copyHint = "Copy failed — select the link below";
    }
  }

  async function hostGame() {
    busy = true;
    error = "";
    try {
      const players = configuredSeats.map((seat) => seat.id);
      const names = Object.fromEntries(
        configuredSeats.map((seat) => [seat.id, seat.name]),
      );
      const created = await createGame(
        players,
        names,
        aiSeatIds(ALL_SEATS, aiSeats, hostCount),
      );
      gameId = created.gameId;
      const cfg = await fetchConfig();
      devDiceAvailable = cfg.devDiceOverride;
      saveHostSeatTokens(localStorage, cfg.devDiceOverride, gameId, created.seats);
      const first = players[0];
      playerId = first;
      token = created.seats?.find((seat) => seat.playerId === first)?.token ?? "";
      snapshot = created;
      refreshFailed = false;
      persistSession();
      syncSeatInUrl(playerId);
    } catch (err) {
      error = err instanceof Error ? err.message : "create failed";
    } finally {
      busy = false;
    }
  }

  async function resumeGame() {
    busy = true;
    error = "";
    try {
      const joined = await joinGame(gameId, playerId);
      token = joined.token;
      persistSession();
      syncSeatInUrl(playerId);
      await refresh();
    } catch (err) {
      error = err instanceof Error ? err.message : "join failed";
    } finally {
      busy = false;
    }
  }

  async function setAutoRoll(enabled: boolean) {
    await act("set_auto_roll", { enabled });
  }

  async function act(action: string, args?: Record<string, unknown>) {
    if (!snapshot) return;
    if (!token) {
      error = `Join as ${playerId} before taking actions.`;
      return;
    }
    busy = true;
    error = "";
    try {
      snapshot = await sendAction(gameId, token, snapshot.version, action, args);
    } catch (err) {
      error = err instanceof Error ? err.message : "action failed";
      await refresh();
    } finally {
      busy = false;
    }
  }

  function pickLanding(nodeId: string) {
    void act("choose_destination", { destination_id: nodeId });
  }

  const myTurn = $derived(
    snapshot?.state.currentPlayerId === playerId &&
      !busy &&
      snapshot?.state.phase !== "game_over",
  );

  const canPickOnBoard = $derived(
    Boolean(token && myTurn && snapshot?.state.phase === "choose_move" && landingChoices.length > 0),
  );

  const showDiceInputs = $derived(devDiceAvailable && diceOverride);

  const myPlayer = $derived(
    snapshot?.state.players.find((p) => p.id === playerId) ?? null,
  );

  $effect(() => {
    if (shouldPollGame(snapshot, playerId, Boolean(token), refreshFailed)) {
      startPoll();
    } else {
      stopPoll();
    }
  });

  onMount(() => {
    restoreSession();
    readQuery();
    void fetchConfig().then((cfg) => {
      devDiceAvailable = cfg.devDiceOverride;
    });
    if (gameId && token) {
      void refresh();
    }
  });

  onDestroy(stopPoll);
</script>

<main>
  <header class="hero">
    <h1>Barons of Sol</h1>
  </header>

  {#if winner}
    <section class="game-over" role="status">
      <h2>Game over</h2>
      <p><strong>{winner.name}</strong> wins. The Syndicate collects whatever remains.</p>
    </section>
  {/if}

  {#if !snapshot}
    <section class="panel lobby">
      <h2>Start or join</h2>
      <div class="row">
        <label>
          Players
          <select bind:value={hostCount}>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
          </select>
        </label>
        <button type="button" disabled={busy} onclick={hostGame}>Host new game</button>
      </div>
      <fieldset class="seat-config">
        <legend>Seat types</legend>
        {#each configuredSeats as seat (seat.id)}
          <label class="inline">
            {seat.name}
            <select
              value={seat.isAi ? "ai" : "human"}
              disabled={seat.id === ALL_SEATS[0]}
              onchange={(event) => {
                aiSeats = setSeatAi(
                  ALL_SEATS,
                  aiSeats,
                  seat.id,
                  event.currentTarget.value === "ai",
                );
              }}
            >
              <option value="human">Human</option>
              <option value="ai">AI</option>
            </select>
          </label>
        {/each}
        <p class="hint">The host remains human. Configure any or all other seats as AI.</p>
      </fieldset>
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
            {#each ALL_SEATS as seat}
              <option value={seat}>{seat}</option>
            {/each}
          </select>
        </label>
        <button type="button" disabled={busy || !gameId} onclick={resumeGame}>Join / resume</button>
      </div>
      {#if error}<p class="error">{error}</p>{/if}
    </section>
  {:else}
    <div class="game-shell">
      <div class="board-column">
        <BoardMap
          players={snapshot.state.players}
          deeds={snapshot.state.deeds}
          landingChoices={landingChoices}
          canPickLanding={canPickOnBoard}
          onPickLanding={pickLanding}
        />
        <DeedHoldings players={snapshot.state.players} deeds={snapshot.state.deeds} />
      </div>
      <aside class="side-panel">
        <div class="panel compact">
          <p class="meta">
            Game <code>{gameId}</code> · v{snapshot.version} · phase <code>{snapshot.state.phase}</code>
          </p>
          <code class="link">{joinUrl || gameId}</code>
          <div class="session-actions">
            <button type="button" class="small linkish" onclick={copyJoinLink}>Copy join link</button>
            <button type="button" class="small linkish" disabled={busy} onclick={quitGame}>Quit game</button>
          </div>
          <p class="hint">Quit clears this seat on this device; the server game continues.</p>
          {#if copyHint}<p class="hint">{copyHint}</p>{/if}
          {#if !token}
            <p class="warn">Join as {playerId} to take actions for this seat.</p>
          {/if}
        </div>

        <PlayersPanel state={snapshot.state} viewerId={playerId} />

        {#if devDiceAvailable}
          <div class="panel compact toggles dev-local">
            <label>
              Local test seat
              <select
                value={playerId}
                disabled={busy}
                onchange={(event) => {
                  void switchLocalSeat(event.currentTarget.value);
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
                onchange={(event) => setDiceOverride((event.currentTarget as HTMLInputElement).checked)}
              />
              Dev dice override
            </label>
          </div>
        {/if}
        {#if token && myPlayer && !myPlayer.is_ai && !myPlayer.eliminated}
          <div class="panel compact toggles">
            <label class="inline">
              <input
                type="checkbox"
                checked={myPlayer.auto_roll ?? false}
                disabled={busy}
                onchange={(event) => {
                  void setAutoRoll((event.currentTarget as HTMLInputElement).checked);
                }}
              />
              Auto-roll my dice (pauses for refueling and other decisions)
            </label>
          </div>
        {/if}

        {#if snapshot.state.phase !== "game_over"}
          <section class="panel actions">
            <h2>Actions</h2>
            <p class="meta turn-line">
              Turn: <strong>{snapshot.state.currentPlayerId}</strong>
              {#if myTurn}(your move){/if}
            </p>
            <ActionPanel
              gameState={snapshot.state}
              {playerId}
              {myTurn}
              hasToken={Boolean(token)}
              {showDiceInputs}
              bind:dieA
              bind:dieB
              {pickDice}
              {act}
            />
          </section>
        {/if}

        <EventLog events={snapshot.state.log ?? []} names={nameMap} />
        {#if error}<p class="error">{error}</p>{/if}
      </aside>
    </div>
  {/if}
</main>

<style>
  main {
    font-family: system-ui, sans-serif;
    max-width: 120rem;
    margin: 0 auto;
    padding: 0.75rem 1rem 2rem;
    color: #101828;
  }
  .hero {
    margin-bottom: 0.75rem;
  }
  .hero h1 {
    margin-bottom: 0.15rem;
    font-size: 1.35rem;
  }
  .game-shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(17rem, 22rem);
    gap: 1rem;
    align-items: start;
  }
  @media (max-width: 900px) {
    .game-shell {
      grid-template-columns: 1fr;
    }
  }
  .board-column {
    min-width: 0;
  }
  .side-panel {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }
  .side-panel > :global(.log),
  .side-panel > .panel {
    flex-shrink: 0;
  }
  @media (min-width: 901px) {
    .side-panel {
      max-height: calc(100vh - 5rem);
      overflow: auto;
    }
  }
  .panel {
    padding: 0.75rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.75rem;
    background: #f9fafb;
  }
  .panel.compact {
    padding: 0.5rem 0.65rem;
  }
  .panel.actions h2 {
    margin: 0 0 0.35rem;
    font-size: 1rem;
  }
  .lobby h2 {
    margin-top: 0;
  }
  .seat-config {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
    margin: 1rem 0;
    padding: 0.65rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.5rem;
  }
  .seat-config .hint {
    flex-basis: 100%;
  }
  .game-over {
    margin: 0.75rem 0;
    padding: 0.75rem 1rem;
    border-radius: 0.75rem;
    background: #ecfdf3;
    border: 1px solid #12b76a;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: end;
    margin-top: 0.5rem;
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
  }
  @media (max-width: 900px) {
    input,
    select,
    button {
      min-height: 2.5rem;
    }
  }
  button.small {
    font-size: 0.8rem;
  }
  button.linkish {
    background: transparent;
    border: 1px solid #d0d5dd;
  }
  .session-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.35rem;
  }
  .link {
    display: block;
    word-break: break-all;
    font-size: 0.72rem;
    margin: 0.35rem 0 0;
    padding: 0.25rem;
    background: #fff;
    border-radius: 0.35rem;
  }
  .meta {
    font-size: 0.82rem;
    margin: 0;
  }
  .turn-line {
    margin-bottom: 0.35rem;
  }
  .hint {
    font-size: 0.75rem;
    color: #027a48;
    margin: 0.25rem 0 0;
  }
  .warn {
    font-size: 0.8rem;
    color: #b54708;
    margin: 0.35rem 0 0;
  }
  .error {
    color: #b42318;
    font-size: 0.85rem;
    margin: 0;
  }
  .toggles {
    background: #fff;
  }
  .dev-local label:first-child {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.82rem;
    margin-bottom: 0.5rem;
  }
</style>