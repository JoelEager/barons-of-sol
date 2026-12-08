<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import ActionPanel from "./actions/ActionPanel.svelte";
  import BoardMap from "./board/BoardMap.svelte";
  import EventLogDrawer from "./eventLog/EventLogDrawer.svelte";
  import Toast from "./eventLog/Toast.svelte";
  import { toastEntries } from "./eventLog/toastModel";
  import GameMenuPill from "./layout/GameMenuPill.svelte";
  import DevToolsSheet from "./dev/DevToolsSheet.svelte";
  import { createGameExtras } from "./dev/devTools";
  import MobileGameSheet from "./layout/MobileGameSheet.svelte";
  import HowToPlaySheet from "./howto/HowToPlaySheet.svelte";
  import type { HowToSectionId } from "./howto/howToSections";
  import { shouldAutoOpenHowToPlay } from "./howto/howToIntroGate";
  import { hasSeenHowToPlay, markHowToPlaySeen } from "./howto/howToPlayStorage";
  import PlayerCards from "./players/PlayerCards.svelte";
  import DeedCardLayer from "./deeds/DeedCardLayer.svelte";
  import { shieldMapGestures } from "./layout/panelGesture";
  import {
    desktopOverlayInsets,
    isMobileLayout,
    mobileOverlayInsets,
    readLogOpenPreference,
  } from "./layout/gameLayout";
  import { playerDisplayName } from "./players/playerNames";
  import { clearSession, loadSession, saveSession } from "./session";
  import {
    describeLastPlayed,
    loadRecentGames,
    recordRecentGame,
    type RecentGame,
  } from "./recentGames";
  import { activateSeat, clearGameFromUrl, saveHostSeatTokens, syncGameInUrl } from "./players/seatSwitch";
  import { isSpectator, SPECTATOR_ID } from "./players/spectator";
  import {
    FLARE_CARDS,
    FLARE_DECK_NAME,
    FUEL_DEPOT_NAME_PLURAL,
    FUEL_UNIT_NAME,
    GAME_TITLE,
    GITHUB_REPO_URL,
    LAST_SEAT_KEY,
  } from "./config";
  import { aiSeatIds, lobbySeats, setSeatAi } from "./players/lobby";
  import { shouldPollGame, shouldReplaceSnapshot } from "./polling";
  import {
    createTabAttentionController,
    maybeRequestNotificationPermission,
    type TabAttentionController,
  } from "./layout/tabAttention";
  import {
    createGame,
    fetchConfig,
    fetchGame,
    joinGame,
    sendAction,
    type GameSnapshot,
  } from "./api";
  import {
    configureSoundEffects,
    consumeNewSoundEvents,
    installUiSoundEffects,
    loadSoundPreferences,
    playEventSoundCues,
    playSoundEffect,
    prepareSoundEffects,
    saveSoundPreferences,
  } from "./audio/soundEffects";

  const ALL_SEATS = ["ada", "bea", "cy", "dee", "eve", "fae"] as const;

  let gameId = $state("");
  let playerId = $state(SPECTATOR_ID);
  let token = $state("");
  let snapshot = $state<GameSnapshot | null>(null);
  let error = $state("");
  let busy = $state(false);
  let dieA = $state(1);
  let dieB = $state(1);
  let hostCount = $state(2);
  let aiSeats = $state<string[]>([]);
  let devToolsAvailable = $state(false);
  let devToolsOpen = $state(false);
  let devFirstPlayer = $state("");
  let devFlareCard = $state("");
  let devStateText = $state("");
  let diceOverride = $state(false);
  let copyHint = $state("");
  let refreshFailed = $state(false);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tabAttention = $state<TabAttentionController | undefined>();
  let viewportWidth = $state(
    typeof window !== "undefined" ? window.innerWidth : 1200,
  );
  let logOpen = $state(
    typeof localStorage !== "undefined" ? readLogOpenPreference(localStorage) : true,
  );
  let fitTick = $state(0);
  let mobileSheetHeight = $state(140);
  let boardMap: BoardMap | undefined = $state();
  let animatingPlayerId = $state("");
  let deedCardNodeId = $state<string | null>(null);
  let deedCardFromMap = $state(false);
  let recentGames = $state<RecentGame[]>([]);
  let howToOpen = $state(false);
  let howToScrollTo = $state<HowToSectionId | undefined>(undefined);
  let seenHowToPlay = $state(
    typeof localStorage !== "undefined" ? hasSeenHowToPlay(localStorage) : true,
  );

  const initialSoundPreferences =
    typeof localStorage === "undefined" ? { enabled: true, volume: 0.8 } : loadSoundPreferences(localStorage);
  let soundEnabled = $state(initialSoundPreferences.enabled);
  let soundVolume = $state(initialSoundPreferences.volume);
  configureSoundEffects(initialSoundPreferences);
  let soundLogGameId = "";
  let soundLogCursor = -1;
  let turnSoundInitialized = false;
  let wasSeatTurn = false;

  const displayedCurrentPlayerId = $derived(
    animatingPlayerId || snapshot?.state.currentPlayerId || "",
  );

  const nameMap = $derived(
    Object.fromEntries(
      (snapshot?.state.players ?? []).map((row) => [row.id, row.name] as const),
    ),
  );

  const configuredSeats = $derived(lobbySeats(ALL_SEATS.slice(0, hostCount), aiSeats));

  const joinUrl = $derived.by(() => {
    if (!gameId || typeof window === "undefined") return "";
    const url = new URL(window.location.href);
    url.searchParams.set("game", gameId);
    url.searchParams.delete("seat");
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
      recentGames = loadRecentGames(localStorage);
    } catch {
      // The lobby can still be reset when browser storage is blocked.
    }
    if (gameId && playerId && !isSpectator(playerId)) {
      token = loadSession(localStorage, gameId, playerId)?.token ?? "";
    }
  }

  function readQuery() {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const gid = params.get("game");
    const seat = params.get("seat");
    if (!gid) return;
    gameId = gid;
    if (seat) {
      playerId = seat;
      token = loadSession(localStorage, gid, seat)?.token ?? "";
      return;
    }
    const seatedToken = !isSpectator(playerId)
      ? loadSession(localStorage, gid, playerId)?.token ?? ""
      : "";
    if (seatedToken) {
      token = seatedToken;
      return;
    }
    playerId = SPECTATOR_ID;
    token = "";
  }

  function persistSession() {
    try {
      localStorage.setItem(LAST_SEAT_KEY, JSON.stringify({ gameId, playerId }));
      if (isSpectator(playerId) || !token) return;
      saveSession(localStorage, { gameId, playerId, token });
    } catch {
      // The in-memory credentials still work when browser storage is blocked.
    }
  }

  function changeSeat(seat: string) {
    if (seat === playerId) return;
    playerId = seat;
    token =
      gameId && !isSpectator(seat)
        ? loadSession(localStorage, gameId, seat)?.token ?? ""
        : "";
    error = "";
    if (gameId) syncGameInUrl(gameId);
  }

  async function switchLocalSeat(seat: string) {
    if (!devToolsAvailable || !gameId || seat === playerId) return;
    busy = true;
    error = "";
    try {
      playerId = seat;
      token = await activateSeat(localStorage, gameId, seat, joinGame);
      persistSession();
      syncGameInUrl(gameId);
    } catch (err) {
      token = loadSession(localStorage, gameId, seat)?.token ?? "";
      error = err instanceof Error ? err.message : "seat switch failed";
    } finally {
      busy = false;
    }
  }

  function setDiceOverride(on: boolean) {
    diceOverride = on;
  }

  // The override is one-shot: picking dice disarms it so the next roll is
  // honest again unless the dev re-arms it.
  function pickDice(): [number, number] | null {
    if (!devToolsAvailable || !diceOverride) return null;
    const dice: [number, number] = [dieA, dieB];
    diceOverride = false;
    return dice;
  }

  function trackRecentGame(expiresAtSeconds?: number | null) {
    if (isSpectator(playerId) || !token || !gameId || !expiresAtSeconds) return;
    recentGames = recordRecentGame(localStorage, {
      gameId,
      playerId,
      token,
      playerName:
        myPlayer?.name ??
        lobbySeats(ALL_SEATS, []).find((seat) => seat.id === playerId)?.name ??
        playerId,
      expiresAt: expiresAtSeconds * 1000,
    });
  }

  async function refresh() {
    const requestedGame = gameId;
    const requestedSeat = playerId;
    if (!requestedGame) return;
    try {
      const next = await fetchGame(requestedGame);
      // A seat switch or quit while pending must not restore stale state.
      if (gameId !== requestedGame || playerId !== requestedSeat) return;
      if (shouldReplaceSnapshot(snapshot, next)) {
        snapshot = next;
      }
      if (
        !isSpectator(playerId) &&
        next.state.players.find((player) => player.id === playerId)?.is_ai
      ) {
        playerId = next.state.players.find((player) => !player.is_ai)?.id ?? playerId;
        token = "";
        syncGameInUrl(gameId);
      }
      trackRecentGame(next.expiresAt);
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
    devToolsOpen = false;
    refreshFailed = false;
    recentGames = loadRecentGames(localStorage);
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
        devToolsAvailable
          ? createGameExtras({
              firstPlayer: devFirstPlayer,
              flareCard: devFlareCard,
              stateJson: devStateText,
            })
          : {},
      );
      gameId = created.gameId;
      const cfg = await fetchConfig();
      devToolsAvailable = cfg.devTools;
      saveHostSeatTokens(localStorage, cfg.devTools, gameId, created.seats);
      const first = players[0];
      playerId = first;
      token = created.seats?.find((seat) => seat.playerId === first)?.token ?? "";
      snapshot = created;
      refreshFailed = false;
      playSoundEffect("game-start");
      persistSession();
      trackRecentGame(created.expiresAt);
      syncGameInUrl(gameId);
      maybeRequestNotificationPermission();
      bumpMapFit();
    } catch (err) {
      error = err instanceof Error ? err.message : "create failed";
    } finally {
      busy = false;
    }
  }

  async function watchGame() {
    busy = true;
    error = "";
    try {
      await refresh();
      persistSession();
      syncGameInUrl(gameId);
      maybeRequestNotificationPermission();
      bumpMapFit();
    } catch (err) {
      error = err instanceof Error ? err.message : "watch failed";
    } finally {
      busy = false;
    }
  }

  async function resumeRecent(recent: RecentGame) {
    busy = true;
    error = "";
    try {
      gameId = recent.gameId;
      playerId = recent.playerId;
      token = recent.token;
      await refresh();
      if (!snapshot) return;
      persistSession();
      syncGameInUrl(gameId);
      maybeRequestNotificationPermission();
      bumpMapFit();
    } catch (err) {
      error = err instanceof Error ? err.message : "resume failed";
    } finally {
      busy = false;
    }
  }

  async function resumeGame() {
    if (isSpectator(playerId)) {
      return watchGame();
    }
    busy = true;
    error = "";
    try {
      const joined = await joinGame(gameId, playerId);
      token = joined.token;
      persistSession();
      syncGameInUrl(gameId);
      maybeRequestNotificationPermission();
      await refresh();
      bumpMapFit();
    } catch (err) {
      error = err instanceof Error ? err.message : "join failed";
    } finally {
      busy = false;
    }
  }

  async function act(action: string, args?: Record<string, unknown>) {
    if (!snapshot) return;
    if (!token) {
      error = isSpectator(playerId)
        ? "Choose a player seat in the lobby to take actions."
        : `Join as ${playerId} before taking actions.`;
      return;
    }
    busy = true;
    error = "";
    try {
      snapshot = await sendAction(gameId, token, snapshot.version, action, args);
      trackRecentGame(snapshot.expiresAt);
    } catch (err) {
      error = err instanceof Error ? err.message : "action failed";
      await refresh();
    } finally {
      busy = false;
    }
  }


  const myTurn = $derived(
    !isSpectator(playerId) &&
      snapshot?.state.currentPlayerId === playerId &&
      !busy &&
      !animatingPlayerId &&
      snapshot?.state.phase !== "game_over",
  );

  const autoOpenHowToPlay = $derived.by(() =>
    shouldAutoOpenHowToPlay({
      seenHowToPlay,
      inGame: Boolean(snapshot),
      phase: snapshot?.state.phase ?? "",
      myTurn,
    }),
  );

  $effect(() => {
    if (autoOpenHowToPlay) openHowToPlay();
  });

  function openHowToPlay(section?: HowToSectionId) {
    howToScrollTo = section;
    howToOpen = true;
    markHowToSeen();
  }

  function closeHowToPlay() {
    howToOpen = false;
    howToScrollTo = undefined;
  }

  function markHowToSeen() {
    if (seenHowToPlay) return;
    try {
      markHowToPlaySeen(localStorage);
    } catch {
      // ignore blocked storage
    }
    seenHowToPlay = true;
  }


  function openDeedCard(nodeId: string, fromMap = false) {
    deedCardNodeId = nodeId;
    deedCardFromMap = fromMap;
  }

  function closeDeedCard() {
    deedCardNodeId = null;
    deedCardFromMap = false;
  }

  const deedCardAnchor = $derived.by(() => {
    if (!deedCardNodeId || !deedCardFromMap || isMobileLayout(viewportWidth)) return null;
    return boardMap?.nodeClientPoint(deedCardNodeId) ?? null;
  });

  const showDiceInputs = $derived(devToolsAvailable && diceOverride);

  const myPlayer = $derived(
    snapshot?.state.players.find((p) => p.id === playerId) ?? null,
  );

  const toastRows = $derived(
    snapshot && token && !isSpectator(playerId) && !myPlayer?.eliminated
      ? toastEntries(snapshot.state.log ?? [], playerId, {
          playerName: (id) => nameMap[id] ?? id,
        })
      : [],
  );

  const isMobile = $derived(isMobileLayout(viewportWidth));

  const mapOverlayInsets = $derived(
    isMobile
      ? mobileOverlayInsets(mobileSheetHeight)
      : desktopOverlayInsets(16),
  );

  const aiPlayerMap = $derived(
    Object.fromEntries(
      (snapshot?.state.players ?? []).map(
        (row) => [row.id, Boolean(row.is_ai)] as const,
      ),
    ),
  );

  function bumpMapFit() {
    fitTick += 1;
  }

  $effect(() => {
    if (shouldPollGame(snapshot, playerId, Boolean(token), refreshFailed)) {
      startPoll();
    } else {
      stopPoll();
    }
  });

  $effect(() => {
    tabAttention?.update({
      inGame: Boolean(snapshot),
      spectating: Boolean(snapshot) && (isSpectator(playerId) || !token),
      myTurn,
      hasToken: Boolean(token),
      gameOver: snapshot?.state.phase === "game_over",
      currentPlayerName: snapshot
        ? playerDisplayName(displayedCurrentPlayerId, snapshot.state.players, nameMap)
        : "",
    });
  });

  $effect(() => {
    const preferences = { enabled: soundEnabled, volume: soundVolume };
    configureSoundEffects(preferences);
    if (typeof localStorage !== "undefined") saveSoundPreferences(localStorage, preferences);
  });

  $effect(() => {
    if (!snapshot) {
      soundLogGameId = "";
      soundLogCursor = -1;
      turnSoundInitialized = false;
      wasSeatTurn = false;
      return;
    }
    if (soundEnabled) prepareSoundEffects();
    const log = snapshot.state.log ?? [];
    if (soundLogGameId !== snapshot.gameId) {
      soundLogGameId = snapshot.gameId;
      soundLogCursor = log.length;
      return;
    }
    const previousCursor = soundLogCursor;
    const consumed = consumeNewSoundEvents(log, soundLogCursor);
    soundLogCursor = consumed.cursor;
    if (consumed.events.length > 0) {
      const priorEvent = previousCursor > 0 ? log[previousCursor - 1] : undefined;
      playEventSoundCues(consumed.events, playerId, priorEvent ? [priorEvent] : []);
    }
  });

  $effect(() => {
    const seatTurn = Boolean(
      snapshot &&
        token &&
        !isSpectator(playerId) &&
        snapshot.state.currentPlayerId === playerId &&
        snapshot.state.phase !== "game_over",
    );
    if (!turnSoundInitialized) {
      turnSoundInitialized = Boolean(snapshot);
      wasSeatTurn = seatTurn;
      return;
    }
    if (seatTurn && !wasSeatTurn) {
      playSoundEffect("turn-notification", { volumeScale: 0.82 });
    }
    wasSeatTurn = seatTurn;
  });

  onMount(() => {
    tabAttention = createTabAttentionController(document);
    const uninstallUiSounds = installUiSoundEffects(document, () => Boolean(snapshot));
    restoreSession();
    readQuery();
    void fetchConfig().then((cfg) => {
      devToolsAvailable = cfg.devTools;
    });
    if (gameId && token) {
      void refresh().then(() => bumpMapFit());
    }
    const onResize = () => {
      viewportWidth = window.innerWidth;
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      uninstallUiSounds();
    };
  });

  $effect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("game-active", Boolean(snapshot));
    return () => document.body.classList.remove("game-active");
  });

  onDestroy(() => {
    stopPoll();
    tabAttention?.destroy();
  });
</script>

<main class:game-active={Boolean(snapshot)}>
  {#if !snapshot}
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
        a {FLARE_DECK_NAME} card. Players who go bankrupt or run out of fuel are eliminated, and the
        last player left wins.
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
            {#each lobbySeats(ALL_SEATS, []) as seat (seat.id)}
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
          </div>
        </details>
      {/if}
      <div class="row">
        <button type="button" disabled={busy} onclick={hostGame}>Create game</button>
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
  {:else}
    <div class="game-stage" class:mobile={isMobile}>
      {#if !isMobile}
        <EventLogDrawer
          bind:open={logOpen}
          events={snapshot.state.log ?? []}
          names={nameMap}
          aiPlayers={aiPlayerMap}
          onToggle={() => bumpMapFit()}
        />
      {/if}

      <div class="map-stage">
        <BoardMap
          bind:this={boardMap}
          players={snapshot.state.players}
          deeds={snapshot.state.deeds}
          landingChoices={landingChoices}
          overlayInsets={mapOverlayInsets}
          {fitTick}
          mobileMap={isMobile}
          currentPlayerId={displayedCurrentPlayerId}
          events={snapshot.state.log ?? []}
          onAnimationPlayerChange={(id) => {
            animatingPlayerId = id;
          }}
          onOpenDeed={(nodeId) => openDeedCard(nodeId, true)}
        />

        <DeedCardLayer
          nodeId={deedCardNodeId}
          deeds={snapshot.state.deeds}
          players={snapshot.state.players}
          mobile={isMobile}
          anchor={deedCardAnchor}
          onClose={closeDeedCard}
        />

        {#if winner}
          <section class="overlay-banner game-over" role="status" use:shieldMapGestures>
            <strong>{winner.name}</strong> wins.
          </section>
        {/if}

        <div class="hud top-left" use:shieldMapGestures>
          <GameMenuPill
            {gameId}
            {joinUrl}
            {copyHint}
            {busy}
            {token}
            {playerId}
            playerName={myPlayer?.name ?? playerId}
            {devToolsAvailable}
            onCopyLink={() => void copyJoinLink()}
            onQuit={quitGame}
            onRename={(name) => void act("rename", { name })}
            onOpenDevTools={() => {
              devToolsOpen = true;
            }}
            {soundEnabled}
            {soundVolume}
            onSoundEnabled={(enabled) => {
              soundEnabled = enabled;
            }}
            onSoundVolume={(volume) => {
              soundVolume = volume;
            }}
            onOpenHowTo={() => openHowToPlay()}
          />
        </div>

        {#if !isMobile}
          <div class="hud top-right" use:shieldMapGestures>
            <PlayerCards
              gameState={snapshot.state}
              viewerId={playerId}
              deeds={snapshot.state.deeds}
              currentPlayerId={displayedCurrentPlayerId}
              onOpenDeed={(nodeId) => openDeedCard(nodeId, false)}
            />
          </div>

          {#if snapshot.state.phase !== "game_over"}
            <div class="hud bottom-center action-card" use:shieldMapGestures>
              <Toast entries={toastRows} />
              <p class="turn-line">
                Turn: <strong>{playerDisplayName(displayedCurrentPlayerId, snapshot.state.players, nameMap)}</strong>
                {#if myTurn}(your move){/if}
              </p>
              <ActionPanel
                gameState={snapshot.state}
                {playerId}
                {myTurn}
                currentPlayerId={displayedCurrentPlayerId}
                hasToken={Boolean(token)}
                showDiceInputs={false}
                bind:dieA
                bind:dieB
                {pickDice}
                {act}
                onOpenDeed={(nodeId) => openDeedCard(nodeId, false)}
                onOpenHowTo={openHowToPlay}
              />
              {#if error}<p class="error">{error}</p>{/if}
            </div>
          {:else if error}
            <p class="hud error-floating" use:shieldMapGestures>{error}</p>
          {/if}
        {/if}

        <div
          class="hud bottom-right zoom-cluster"
          class:mobile={isMobile}
          style={isMobile ? `bottom: calc(${mobileSheetHeight}px + 0.65rem)` : undefined}
          use:shieldMapGestures
        >
          <button type="button" class="zoom-btn" aria-label="Zoom in" onclick={() => boardMap?.zoomIn()}
            >+</button
          >
          <button type="button" class="zoom-btn" aria-label="Zoom out" onclick={() => boardMap?.zoomOut()}
            >−</button
          >
          <button type="button" class="zoom-btn wide" onclick={() => boardMap?.resetView()}>Reset</button>
        </div>
      </div>

      {#if isMobile}
        <MobileGameSheet
          {snapshot}
          names={nameMap}
          aiPlayers={aiPlayerMap}
          {playerId}
          {myTurn}
          currentPlayerId={displayedCurrentPlayerId}
          hasToken={Boolean(token)}
          showDiceInputs={devToolsAvailable && diceOverride}
          bind:dieA
          bind:dieB
          {pickDice}
          {act}
          deeds={snapshot.state.deeds}
          toastEntries={toastRows}
          onSheetHeight={(px) => {
            if (Math.abs(px - mobileSheetHeight) > 2) {
              mobileSheetHeight = px;
              bumpMapFit();
            }
          }}
          onOpenDeed={(nodeId) => openDeedCard(nodeId, false)}
          onOpenHowTo={openHowToPlay}
        />
        {#if error}
          <p class="mobile-error" use:shieldMapGestures>{error}</p>
        {/if}
      {/if}
    </div>
  {/if}

  <HowToPlaySheet open={howToOpen} scrollTo={howToScrollTo} onClose={closeHowToPlay} />
  {#if devToolsAvailable && snapshot}
    <DevToolsSheet
      open={devToolsOpen}
      {busy}
      gameState={snapshot.state}
      version={snapshot.version}
      {playerId}
      {diceOverride}
      bind:dieA
      bind:dieB
      onDiceOverride={setDiceOverride}
      onSwitchSeat={(seat) => void switchLocalSeat(seat)}
      act={(action, args) => void act(action, args)}
      onClose={() => {
        devToolsOpen = false;
      }}
    />
  {/if}
</main>

<style>
  main {
    font-family: var(--bos-font-body);
    max-width: 90rem;
    margin: 0 auto;
    padding: 0.75rem 1rem 2rem;
    color: var(--bos-text);
    background: var(--bos-bg-deep);
    min-height: 100dvh;
  }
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
  main.game-active {
    max-width: none;
    margin: 0;
    padding: 0;
    height: 100dvh;
    overflow: hidden;
  }
  .game-stage {
    display: flex;
    height: 100%;
    width: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .game-stage.mobile {
    flex-direction: column;
    position: relative;
  }
  .map-stage {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: #060a14;
  }
  .hud {
    position: absolute;
    z-index: 5;
    pointer-events: auto;
  }
  .top-left {
    top: 0.65rem;
    left: 0.65rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
    max-width: min(92vw, 20rem);
  }
  .top-right {
    top: 0.65rem;
    right: 0.65rem;
  }
  .bottom-center {
    left: 50%;
    bottom: 1rem;
    transform: translateX(-50%);
    width: min(92vw, 24rem);
    max-height: min(38vh, 18rem);
    overflow-y: auto;
  }
  .bottom-right {
    right: 0.65rem;
    bottom: 0.65rem;
    display: flex;
    gap: 0.25rem;
    z-index: 9;
  }
  .zoom-cluster.mobile {
    z-index: 12;
  }
  .action-card {
    padding: 0.45rem 0.6rem;
    border-radius: var(--bos-radius-bevel);
    border: 1px solid var(--bos-border);
    background: var(--bos-bg-panel);
    backdrop-filter: var(--bos-blur);
    box-shadow: var(--bos-shadow-panel);
    color: var(--bos-text);
  }
  .overlay-banner.game-over {
    top: 3.5rem;
    left: 50%;
    transform: translateX(-50%);
    padding: 0.45rem 0.75rem;
    border-radius: 999px;
    background: rgba(8, 28, 18, 0.92);
    border: 1px solid #12b76a;
    color: #6cf2a8;
    font-size: 0.85rem;
  }
  .zoom-btn {
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border-radius: var(--bos-radius-sm);
    border: 1px solid var(--bos-border);
    background: var(--bos-bg-panel-solid);
    backdrop-filter: var(--bos-blur);
    color: var(--bos-neon-cyan);
    font-size: 1.05rem;
    line-height: 1;
    cursor: pointer;
    box-shadow: var(--bos-shadow-panel);
  }
  .zoom-btn:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
  .zoom-btn.wide {
    width: auto;
    padding: 0 0.55rem;
    font-size: 0.78rem;
  }
  .error-floating,
  .mobile-error,
  .error {
    color: #ff8a8a;
  }
  .error-floating {
    left: 50%;
    bottom: 1rem;
    transform: translateX(-50%);
    padding: 0.35rem 0.6rem;
    border-radius: 0.5rem;
    background: var(--bos-bg-panel-solid);
    border: 1px solid rgba(255, 107, 46, 0.45);
  }
  .mobile-error {
    position: fixed;
    left: 0.5rem;
    right: 0.5rem;
    bottom: calc(10.5rem + env(safe-area-inset-bottom, 0px));
    z-index: 10;
    margin: 0;
    padding: 0.35rem 0.5rem;
    border-radius: 0.45rem;
    background: var(--bos-bg-panel-solid);
    border: 1px solid rgba(255, 107, 46, 0.45);
    font-size: 0.82rem;
    text-align: center;
    pointer-events: none;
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
  .dev-options .seed-state {
    flex-basis: 100%;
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
  .turn-line {
    margin: 0 0 0.35rem;
    font-size: 0.82rem;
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
</style>