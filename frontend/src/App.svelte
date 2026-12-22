<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import DevToolsSheet from "./dev/DevToolsSheet.svelte";
  import { createGameExtras, parseSeedSource } from "./dev/devTools";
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
  import { findPlayer } from "./players/playerRows";
  import { aiSeatIds, hotseatSeatIds, lobbySeats } from "./players/lobby";
  import { hotseatFollowSeat } from "./players/hotseat";
  import { activateSeat, clearGameFromUrl, saveHostSeatTokens, syncGameInUrl } from "./players/seatSwitch";
  import { isSpectator, SPECTATOR_ID } from "./players/spectator";
  import { shouldPollGame, shouldReplaceSnapshot } from "./polling";
  import { recordRecentGame, type RecentGame } from "./recentGames";
  import { clearSession, loadSession } from "./session";
  import { forgetPlaySession, persistPlaySession, restorePlaySession } from "./players/playSession";
  import { createGameSoundPlayback } from "./audio/gameSoundPlayback";
  import {
    createGame,
    fetchConfig,
    fetchGame,
    joinGame,
    seedGame,
    sendAction,
    type GameSnapshot,
  } from "./api";
  import {
    configureSoundEffects,
    DEFAULT_SOUND_PREFERENCES,
    installUiSoundEffects,
    loadSoundPreferences,
    playSoundEffect,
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
    typeof localStorage === "undefined" ? DEFAULT_SOUND_PREFERENCES : loadSoundPreferences(localStorage);
  let soundEnabled = $state(initialSoundPreferences.enabled);
  let soundVolume = $state(initialSoundPreferences.volume);
  configureSoundEffects(initialSoundPreferences);
  const gameSounds = createGameSoundPlayback();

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
    const restored = restorePlaySession(localStorage);
    gameId = restored.gameId;
    playerId = restored.playerId || playerId;
    token = restored.token;
    recentGames = restored.recentGames;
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
    persistPlaySession(localStorage, { gameId, playerId, token });
  }

  function enterGameSession() {
    persistSession();
    syncGameInUrl(gameId);
    maybeRequestNotificationPermission();
  }

  async function withBusy(
    fallback: string,
    body: () => Promise<void>,
    onError?: () => void | Promise<void>,
  ) {
    busy = true;
    error = "";
    try {
      await body();
    } catch (err) {
      error = err instanceof Error ? err.message : fallback;
      await onError?.();
    } finally {
      busy = false;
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
    await withBusy(
      "seat switch failed",
      async () => {
        playerId = seat;
        token = await activateSeat(localStorage, gameId, seat, joinGame);
        persistSession();
        syncGameInUrl(gameId);
      },
      () => {
        token = loadSession(localStorage, gameId, seat)?.token ?? "";
      },
    );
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
      const viewedSeat = findPlayer(next.state.players, playerId);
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
    recentGames = forgetPlaySession(localStorage, gameId, playerId);
    snapshot = null;
    token = "";
    gameId = "";
    error = "";
    copyHint = "";
    devToolsOpen = false;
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
    await withBusy("create failed", async () => {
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
      await enterCreatedGame(created, players[0]);
    });
  }

  async function seedFromProd(input: string) {
    const source = parseSeedSource(input);
    if (!source) {
      error = "Paste a prod join link with ?game=<code>";
      return;
    }
    await withBusy("seed failed", async () => {
      const created = await seedGame(source.gameId, source.baseUrl);
      // The roster comes from prod; an AI or hotseat first seat lands you in
      // a spectator view until refresh() moves you to a human seat.
      await enterCreatedGame(created, created.state.players[0]?.id ?? SPECTATOR_ID);
    });
  }

  async function enterCreatedGame(created: GameSnapshot, firstPlayerId: string) {
    gameId = created.gameId;
    const cfg = await fetchConfig();
    devToolsAvailable = cfg.devTools;
    saveHostSeatTokens(localStorage, cfg.devTools, gameId, created.seats);
    playerId = firstPlayerId;
    token =
      created.seats?.find((seat) => seat.playerId === firstPlayerId)?.token ?? "";
    snapshot = created;
    refreshFailed = false;
    playSoundEffect("game-start");
    trackRecentGame(created.expiresAt);
    enterGameSession();
    bumpMapFit();
  }

  async function watchGame() {
    await withBusy("watch failed", async () => {
      await refresh();
      enterGameSession();
      bumpMapFit();
    });
  }

  async function resumeRecent(recent: RecentGame) {
    await withBusy("resume failed", async () => {
      gameId = recent.gameId;
      playerId = recent.playerId;
      token = recent.token;
      await refresh();
      if (!snapshot) return;
      enterGameSession();
      bumpMapFit();
    });
  }

  async function resumeGame() {
    if (isSpectator(playerId)) {
      return watchGame();
    }
    await withBusy("join failed", async () => {
      const joined = await joinGame(gameId, playerId);
      token = joined.token;
      enterGameSession();
      await refresh();
      bumpMapFit();
    });
  }

  async function act(action: string, args?: Record<string, unknown>) {
    if (!snapshot) return;
    if (!token) {
      error = isSpectator(playerId)
        ? "Choose a player seat in the lobby to take actions."
        : `Join as ${playerId} before taking actions.`;
      return;
    }
    const version = snapshot.version;
    await withBusy(
      "action failed",
      async () => {
        snapshot = await sendAction(gameId, token, version, action, args, playerId);
        trackRecentGame(snapshot.expiresAt, true);
      },
      () => refresh(),
    );
  }

  const actingPlayerId = $derived(
    snapshot?.state.actingPlayerId || snapshot?.state.currentPlayerId || "",
  );

  const canActNow = $derived(
    !isSpectator(playerId) &&
      !busy &&
      !animatingPlayerId &&
      snapshot?.state.phase !== "game_over",
  );

  const myTurn = $derived(
    canActNow && snapshot?.state.currentPlayerId === playerId,
  );

  const myMove = $derived(canActNow && actingPlayerId === playerId);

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

  const myPlayer = $derived(findPlayer(snapshot?.state.players, playerId));

  function bumpMapFit() {
    fitTick += 1;
  }

  $effect(() => {
    const state = snapshot?.state;
    if (!state) return;
    const follow = hotseatFollowSeat(
      state.players,
      playerId,
      actingPlayerId,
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
      gameSounds.reset();
      return;
    }
    gameSounds.syncLog({
      gameId: snapshot.gameId,
      log: snapshot.state.log ?? [],
      playerId,
      soundEnabled,
    });
  });

  $effect(() => {
    const seatTurn = Boolean(
      snapshot &&
        token &&
        !isSpectator(playerId) &&
        actingPlayerId === playerId &&
        snapshot.state.phase !== "game_over",
    );
    gameSounds.syncTurn({ seatTurn, active: Boolean(snapshot) });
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
      onSeedGame={(source) => void seedFromProd(source)}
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
