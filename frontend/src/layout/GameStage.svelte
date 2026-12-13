<script lang="ts">
  import { onMount } from "svelte";
  import ActionPanel from "../actions/ActionPanel.svelte";
  import BoardMap from "../board/BoardMap.svelte";
  import DeedCardLayer from "../deeds/DeedCardLayer.svelte";
  import DiceTray from "../dice/DiceTray.svelte";
  import {
    diceRollTriggersForEvents,
    diceTrayDisplay,
    shouldAnimateDiceRoll,
  } from "../dice/diceRollModel";
  import EventLogDrawer from "../eventLog/EventLogDrawer.svelte";
  import Toast from "../eventLog/Toast.svelte";
  import { toastEntries } from "../eventLog/toastModel";
  import type { HowToSectionId } from "../howto/howToSections";
  import GameMenuPill from "./GameMenuPill.svelte";
  import MobileGameSheet from "./MobileGameSheet.svelte";
  import {
    desktopOverlayInsets,
    isMobileLayout,
    mobileOverlayInsets,
    readLogOpenPreference,
  } from "./gameLayout";
  import { shieldMapGestures } from "./panelGesture";
  import type { GameSnapshot } from "../api";
  import { playerDisplayName } from "../players/playerNames";
  import { isSpectator } from "../players/spectator";
  import PlayerCards from "../players/PlayerCards.svelte";

  interface Props {
    snapshot: GameSnapshot;
    playerId: string;
    token: string;
    gameId: string;
    copyHint: string;
    busy: boolean;
    error: string;
    devToolsAvailable: boolean;
    fitTick: number;
    displayedCurrentPlayerId: string;
    myTurn: boolean;
    myMove?: boolean;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
    soundEnabled: boolean;
    soundVolume: number;
    onCopyLink: () => void;
    onQuit: () => void;
    onOpenDevTools: () => void;
    onSoundEnabled: (enabled: boolean) => void;
    onSoundVolume: (volume: number) => void;
    onOpenHowTo: (section?: HowToSectionId) => void;
    onAnimationPlayerChange: (playerId: string) => void;
  }

  let {
    snapshot,
    playerId,
    token,
    gameId,
    copyHint,
    busy,
    error,
    devToolsAvailable,
    fitTick,
    displayedCurrentPlayerId,
    myTurn,
    myMove,
    pickDice,
    act,
    soundEnabled,
    soundVolume,
    onCopyLink,
    onQuit,
    onOpenDevTools,
    onSoundEnabled,
    onSoundVolume,
    onOpenHowTo,
    onAnimationPlayerChange,
  }: Props = $props();

  let viewportWidth = $state(
    typeof window !== "undefined" ? window.innerWidth : 1200,
  );
  let logOpen = $state(
    typeof localStorage !== "undefined" ? readLogOpenPreference(localStorage) : true,
  );
  let localFitTick = $state(0);
  let mobileSheetHeight = $state(140);
  let boardMap: BoardMap | undefined = $state();
  let deedCardNodeId = $state<string | null>(null);
  let deedCardFromMap = $state(false);
  let diceTrayAnimate = $state(false);
  let diceLogGameId = "";
  let diceLogCursor = -1;

  const nameMap = $derived(
    Object.fromEntries(
      snapshot.state.players.map((row) => [row.id, row.name] as const),
    ),
  );
  const aiPlayerMap = $derived(
    Object.fromEntries(
      snapshot.state.players.map((row) => [row.id, Boolean(row.is_ai)] as const),
    ),
  );
  const winner = $derived.by(() => {
    if (snapshot.state.phase !== "game_over") return null;
    const alive = snapshot.state.players.filter((player) => !player.eliminated);
    return alive.length === 1 ? alive[0] : null;
  });
  const landingChoices = $derived.by(() => {
    if (snapshot.state.phase !== "choose_move") return [];
    const pending = snapshot.state.pending;
    if (pending?.kind === "choose_move" && Array.isArray(pending.destinations)) {
      return pending.destinations as string[];
    }
    return [];
  });
  const myPlayer = $derived(
    snapshot.state.players.find((player) => player.id === playerId) ?? null,
  );
  const toastRows = $derived(
    token && !isSpectator(playerId) && !myPlayer?.eliminated
      ? toastEntries(snapshot.state.log ?? [], playerId, {
          playerName: (id) => nameMap[id] ?? id,
        })
      : [],
  );
  const diceTrayRows = $derived(
    token && !isSpectator(playerId) && !myPlayer?.eliminated
      ? diceTrayDisplay(snapshot.state.log ?? [], playerId)
      : null,
  );
  const isMobile = $derived(isMobileLayout(viewportWidth));
  const mapOverlayInsets = $derived(
    isMobile
      ? mobileOverlayInsets(mobileSheetHeight)
      : desktopOverlayInsets(16),
  );
  const effectiveFitTick = $derived(fitTick + localFitTick);
  const deedCardAnchor = $derived.by(() => {
    if (!deedCardNodeId || !deedCardFromMap || isMobile) return null;
    return boardMap?.nodeClientPoint(deedCardNodeId) ?? null;
  });

  function bumpMapFit() {
    localFitTick += 1;
  }

  export function previewCurrentPlayerShipBreakup() {
    const id = snapshot.state.currentPlayerId;
    boardMap?.previewShipBreakup(id);
  }

  function openHowToPlay(section?: HowToSectionId) {
    onOpenHowTo(section);
  }

  function openDeedCard(nodeId: string, fromMap = false) {
    deedCardNodeId = nodeId;
    deedCardFromMap = fromMap;
  }

  function closeDeedCard() {
    deedCardNodeId = null;
    deedCardFromMap = false;
  }

  $effect(() => {
    const log = snapshot.state.log ?? [];
    if (diceLogGameId !== gameId) {
      diceLogGameId = gameId;
      diceLogCursor = log.length;
      diceTrayAnimate = false;
      return;
    }
    const previousCursor = diceLogCursor;
    if (previousCursor < 0 || previousCursor > log.length) {
      diceLogCursor = log.length;
      diceTrayAnimate = false;
      return;
    }
    const appended = log.slice(previousCursor);
    diceLogCursor = log.length;
    if (appended.length === 0) return;
    const priorEvent = previousCursor > 0 ? log[previousCursor - 1] : undefined;
    const triggers = diceRollTriggersForEvents(
      appended,
      playerId,
      priorEvent ? [priorEvent] : [],
      previousCursor,
    );
    diceTrayAnimate = shouldAnimateDiceRoll(
      triggers.length,
      typeof document !== "undefined" && document.hidden,
    );
  });

  onMount(() => {
    const onResize = () => {
      viewportWidth = window.innerWidth;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });
</script>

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
        fitTick={effectiveFitTick}
        mobileMap={isMobile}
        currentPlayerId={displayedCurrentPlayerId}
        viewerId={playerId}
        gameId={gameId}
        events={snapshot.state.log ?? []}
        onAnimationPlayerChange={(id) => onAnimationPlayerChange?.(id)}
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
          {copyHint}
          {busy}
          {token}
          {playerId}
          playerName={myPlayer?.name ?? playerId}
          {devToolsAvailable}
          onCopyLink={onCopyLink}
          onQuit={onQuit}
          onRename={(name) => void act("rename", { name })}
          onOpenDevTools={() => onOpenDevTools()}
          {soundEnabled}
          {soundVolume}
          onSoundEnabled={(enabled) => onSoundEnabled(enabled)}
          onSoundVolume={(volume) => onSoundVolume(volume)}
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
            onFocusShip={(id) => boardMap?.focusShip(id)}
          />
        </div>

        {#if snapshot.state.phase !== "game_over"}
          <div class="hud bottom-center action-card bos-scroll" use:shieldMapGestures>
            <div class="action-scroll bos-scroll-body">
              <Toast entries={toastRows} />
              <p class="turn-line">
                Turn: <strong>{playerDisplayName(displayedCurrentPlayerId, snapshot.state.players, nameMap)}</strong>
                {#if myTurn && (myMove ?? true)}(your move){/if}
              </p>
              <ActionPanel
                gameState={snapshot.state}
                {playerId}
                {myTurn}
                {myMove}
                hasToken={Boolean(token)}
                {pickDice}
                {act}
                onOpenDeed={(nodeId) => openDeedCard(nodeId, false)}
                onOpenHowTo={openHowToPlay}
              />
              {#if error}<p class="error">{error}</p>{/if}
            </div>
          </div>
        {:else if error}
          <p class="hud error-floating" use:shieldMapGestures>{error}</p>
        {/if}
      {/if}

      <div
        class="hud bottom-left dice-tray-cluster"
        class:mobile={isMobile}
        style={isMobile ? `bottom: calc(${mobileSheetHeight}px + 0.65rem)` : undefined}
        use:shieldMapGestures
      >
        <DiceTray
          display={diceTrayRows}
          animate={diceTrayAnimate}
          mobile={isMobile}
          {mobileSheetHeight}
          onAnimationDone={() => {
            diceTrayAnimate = false;
          }}
        />
      </div>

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
        {myMove}
        currentPlayerId={displayedCurrentPlayerId}
        hasToken={Boolean(token)}
        {pickDice}
        {act}
        deeds={snapshot.state.deeds}
        toastEntries={toastRows}
        onSheetHeight={(px) => {
          if (Math.abs(px - mobileSheetHeight) > 2) {
            mobileSheetHeight = px;
          }
        }}
        onOpenDeed={(nodeId) => openDeedCard(nodeId, false)}
        onOpenHowTo={openHowToPlay}
        onFocusShip={(id) => boardMap?.focusShip(id)}
      />
      {#if error}
        <p class="mobile-error" use:shieldMapGestures>{error}</p>
      {/if}
    {/if}
  </div>

<style>
  .game-stage {
    position: relative;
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
    max-height: min(20vh, 12.5rem);
  }
  .action-scroll {
    align-self: stretch;
    padding: 0.45rem 0.6rem;
  }
  .bottom-left.dice-tray-cluster {
    left: 0.65rem;
    bottom: 0.65rem;
    z-index: 8;
    max-width: calc(50% - 13rem);
  }
  .bottom-left.dice-tray-cluster.mobile {
    z-index: 12;
    max-width: none;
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

  .turn-line {
    margin: 0 0 0.35rem;
    font-size: 0.82rem;
  }

  .error {
    font-size: 0.85rem;
    margin: 0;
  }
</style>
