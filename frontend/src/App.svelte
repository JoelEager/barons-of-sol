<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import DevToolsSheet from "./dev/DevToolsSheet.svelte";
  import { createGameExtras } from "./dev/devTools";
  import HowToPlaySheet from "./howto/HowToPlaySheet.svelte";
  import type { HowToSectionId } from "./howto/howToSections";
  import { shouldAutoOpenHowToPlay } from "./howto/howToIntroGate";
  import { hasSeenHowToPlay, markHowToPlaySeen } from "./howto/howToPlayStorage";
  import GameStage from "./layout/GameStage.svelte";
  import LobbyScreen from "./layout/LobbyScreen.svelte";
  import {
    createTabAttentionController,
    maybeRequestNotificationPermission,
    type TabAttentionController,
  } from "./layout/tabAttention";
  import { playerDisplayName } from "./players/playerNames";
  import { aiSeatIds, hotseatSeatIds, lobbySeats } from "./players/lobby";
  import { hotseatFollowSeat } from "./players/hotseat";
  import { activateSeat, clearGameFromUrl, saveHostSeatTokens, syncGameInUrl } from "./players/seatSwitch";
  import { isSpectator, SPECTATOR_ID } from "./players/spectator";
  import { shouldPollGame, shouldReplaceSnapshot } from "./polling";
  import { loadRecentGames, recordRecentGame, type RecentGame } from "./recentGames";
  import { clearSession, loadSession, saveSession } from "./session";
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
  import { LAST_SEAT_KEY } from "./config";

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
  let hotseatSeats = $state<string[]>([]);
  let devToolsAvailable = $state(false);
  let devToolsOpen = $state(false);
  let devFirstPlayer = $state("");
  let devFlareCard = $state("");
  let devStateText = $state("");
  let diceOverride = $state(false);
  let copyHint = $state("");
  let refreshFailed = $state(false);
  let initialLoading = $state(false);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let tabAttention = $state<TabAttentionController | undefined>();
  let fitTick = $state(0);
  let animatingPlayerId = $state("");
  let recentGames = $state<RecentGame[]>([]);
  let howToOpen = $state(false);
  let howToScrollTo = $state<HowToSectionId | undefined>(undefined);
  let gameStage: GameStage | undefined = $state();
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

  const configuredSeats = $derived(
    lobbySeats(ALL_SEATS.slice(0, hostCount), aiSeats, hotseatSeats),
  );

  const joinUrl = $derived.by(() => {
    if (!gameId || typeof window === "undefined") return "";
    const url = new URL(window.location.href);
    url.searchParams.set("game", gameId);
    url.searchParams.delete("seat");
    return url.toString();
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

  function trackRecentGame(expiresAtSeconds?: number | null, played = false) {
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
      played,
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
      const viewedSeat = next.state.players.find((player) => player.id === playerId);
      if (
        !isSpectator(playerId) &&
        viewedSeat &&
        (viewedSeat.is_ai || (viewedSeat.is_hotseat && !token))
      ) {
        playerId =
          next.state.players.find((player) => !player.is_ai && !player.is_hotseat)?.id ??
          playerId;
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
        hotseatSeatIds(ALL_SEATS, hotseatSeats, hostCount),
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
      snapshot = await sendAction(gameId, token, snapshot.version, action, args, playerId);
      trackRecentGame(snapshot.expiresAt, true);
    } catch (err) {
      error = err instanceof Error ? err.message : "action failed";
      await refresh();
    } finally {
      busy = false;
    }
  }

  const actingPlayerId = $derived(
    snapshot?.state.actingPlayerId || snapshot?.state.currentPlayerId || "",
  );

  const myTurn = $derived(
    !isSpectator(playerId) &&
      snapshot?.state.currentPlayerId === playerId &&
      !busy &&
      !animatingPlayerId &&
      snapshot?.state.phase !== "game_over",
  );

  const myMove = $derived(
    !isSpectator(playerId) &&
      actingPlayerId === playerId &&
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

  const myPlayer = $derived(
    snapshot?.state.players.find((p) => p.id === playerId) ?? null,
  );

  function bumpMapFit() {
    fitTick += 1;
  }

  $effect(() => {
    const state = snapshot?.state;
    if (!state) return;
    const follow = hotseatFollowSeat(
      state.players,
      playerId,
      state.actingPlayerId || state.currentPlayerId,
      Boolean(token),
    );
    if (follow) {
      playerId = follow;
      persistSession();
    }
  });

  $effect(() => {
    if (shouldPollGame(snapshot, playerId, Boolean(token), refreshFailed)) {
      startPoll();
    } else {
      stopPoll();
    }
  });

  $effect(() => {
    if (snapshot?.state.phase !== "game_over" || !token) return;
    clearSession(localStorage, gameId, playerId);
    token = "";
  });

  $effect(() => {
    tabAttention?.update({
      inGame: Boolean(snapshot),
      spectating: Boolean(snapshot) && (isSpectator(playerId) || !token),
      myTurn: myMove,
      hasToken: Boolean(token),
      gameOver: snapshot?.state.phase === "game_over",
      tradeOffer: snapshot?.state.phase === "trade_offer",
      currentPlayerName: snapshot
        ? playerDisplayName(actingPlayerId, snapshot.state.players, nameMap)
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
        (snapshot.state.actingPlayerId || snapshot.state.currentPlayerId) === playerId &&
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
      initialLoading = true;
      void refresh()
        .then(() => bumpMapFit())
        .finally(() => {
          initialLoading = false;
        });
    }
    return () => {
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
    {#if initialLoading}
      <div class="boot-loading" role="status">
        <span class="boot-spinner" aria-hidden="true"></span>
        <p>Loading game…</p>
      </div>
    {:else}
    <LobbyScreen
      bind:gameId
      {playerId}
      bind:hostCount
      bind:aiSeats
      bind:hotseatSeats
      bind:devFirstPlayer
      bind:devFlareCard
      bind:devStateText
      allSeats={ALL_SEATS}
      {configuredSeats}
      {busy}
      {error}
      {devToolsAvailable}
      {recentGames}
      onChangeSeat={changeSeat}
      onResumeGame={() => void resumeGame()}
      onResumeRecent={(recent) => void resumeRecent(recent)}
      onHostGame={() => void hostGame()}
    />
    {/if}
  {:else}
    <GameStage
      bind:this={gameStage}
      {snapshot}
      {playerId}
      {token}
      {gameId}
      {copyHint}
      {busy}
      {error}
      {devToolsAvailable}
      {fitTick}
      {displayedCurrentPlayerId}
      {myTurn}
      {myMove}
      {pickDice}
      {act}
      {soundEnabled}
      {soundVolume}
      onCopyLink={() => void copyJoinLink()}
      onQuit={quitGame}
      onOpenDevTools={() => {
        devToolsOpen = true;
      }}
      onSoundEnabled={(enabled) => {
        soundEnabled = enabled;
      }}
      onSoundVolume={(volume) => {
        soundVolume = volume;
      }}
      onOpenHowTo={openHowToPlay}
      onAnimationPlayerChange={(id) => {
        animatingPlayerId = id;
      }}
    />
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
      onPreviewShipBreakup={() => {
        gameStage?.previewCurrentPlayerShipBreakup();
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
  main.game-active {
    max-width: none;
    margin: 0;
    padding: 0;
    height: 100dvh;
    overflow: hidden;
  }
  .boot-loading {
    min-height: 70dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    color: var(--bos-text-muted);
  }
  .boot-loading p {
    margin: 0;
  }
  .boot-spinner {
    display: block;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 50%;
    border: 3px solid var(--bos-border);
    border-top-color: var(--bos-neon-cyan);
    animation: boot-spin 0.8s linear infinite;
  }
  @keyframes boot-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
