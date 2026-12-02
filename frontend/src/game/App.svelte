<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import BoardMap from "./BoardMap.svelte";
  import {
    createGame,
    fetchGame,
    joinGame,
    sendAction,
    type GameSnapshot,
    type Pending,
  } from "./api";

  const STORAGE_KEY = "barons-of-sol-session";

  let gameId = $state("");
  let playerId = $state("ada");
  let token = $state("");
  let snapshot = $state<GameSnapshot | null>(null);
  let error = $state("");
  let busy = $state(false);
  let dieA = $state(1);
  let dieB = $state(1);
  let destination = $state("");
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { gameId: string; playerId: string; token: string };
      gameId = saved.gameId;
      playerId = saved.playerId;
      token = saved.token;
    } catch {
      /* ignore */
    }
  }

  function saveSession() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ gameId, playerId, token }));
  }

  async function refresh() {
    if (!gameId) return;
    try {
      snapshot = await fetchGame(gameId);
      error = "";
    } catch (err) {
      error = err instanceof Error ? err.message : "poll failed";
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

  async function hostGame() {
    busy = true;
    error = "";
    try {
      const created = await createGame(["ada", "bea"], { ada: "Ada", bea: "Bea" });
      gameId = created.gameId;
      playerId = "ada";
      token = created.seats?.[0]?.token ?? "";
      snapshot = created;
      saveSession();
      startPoll();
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
      saveSession();
      await refresh();
      startPoll();
    } catch (err) {
      error = err instanceof Error ? err.message : "join failed";
    } finally {
      busy = false;
    }
  }

  async function act(action: string, args?: Record<string, unknown>) {
    if (!snapshot || !token) return;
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

  const myTurn = $derived(
    snapshot?.state.currentPlayerId === playerId && !busy,
  );

  const pending = $derived((snapshot?.state.pending ?? null) as Pending | null);

  const chooseDestinations = $derived(
    pending?.kind === "choose_move" && Array.isArray(pending.destinations)
      ? (pending.destinations as string[])
      : [],
  );

  onMount(() => {
    loadSession();
    if (gameId && token) {
      void refresh().then(startPoll);
    }
  });

  onDestroy(stopPoll);
</script>

<main>
  <header class="hero">
    <h1>Barons of Sol</h1>
    <p>1986 rules · Credits · Fusion pellets · The Syndicate</p>
  </header>

  <section class="panel">
    <h2>Table</h2>
    <div class="row">
      <button type="button" disabled={busy} onclick={hostGame}>Host demo (Ada vs Bea)</button>
    </div>
    <div class="row">
      <label>
        Game id
        <input bind:value={gameId} autocomplete="off" />
      </label>
      <label>
        Seat
        <select bind:value={playerId}>
          <option value="ada">ada</option>
          <option value="bea">bea</option>
        </select>
      </label>
      <button type="button" disabled={busy || !gameId} onclick={resumeGame}>Join / resume</button>
    </div>
    {#if snapshot}
      <p class="meta">
        Version {snapshot.version} · phase <code>{snapshot.state.phase}</code> · turn{" "}
        <strong>{snapshot.state.currentPlayerId}</strong>
        {#if myTurn}(your move){/if}
      </p>
    {/if}
    {#if error}<p class="error">{error}</p>{/if}
  </section>

  {#if snapshot}
    <section class="panel">
      <h2>Your turn</h2>
      {#if !myTurn}
        <p>Waiting for {snapshot.state.currentPlayerId}.</p>
      {:else if snapshot.state.phase === "pre_roll" || snapshot.state.phase === "post_roll"}
        <div class="row">
          <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
          <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
          <button type="button" onclick={() => act("roll", { dice: [dieA, dieB] })}>Roll</button>
          <button type="button" onclick={() => act("end_turn")}>End turn</button>
        </div>
        <div class="row">
          <button type="button" onclick={() => act("refuel", { pellets: 1 })}>Buy 1 pellet</button>
          <button type="button" onclick={() => act("buy_stations", { count: 1 })}>Buy station token</button>
        </div>
      {:else if snapshot.state.phase === "choose_move"}
        <div class="row">
          <select bind:value={destination}>
            <option value="">Pick landing</option>
            {#each chooseDestinations as dest}
              <option value={dest}>{dest}</option>
            {/each}
          </select>
          <button type="button" disabled={!destination} onclick={() => act("choose_destination", { destination_id: destination })}>
            Land
          </button>
        </div>
      {:else if snapshot.state.phase === "buy"}
        <div class="row">
          <button type="button" onclick={() => act("buy_deed")}>Buy deed</button>
          <button type="button" onclick={() => act("decline_buy")}>Decline</button>
        </div>
      {:else if snapshot.state.phase === "solar_flare"}
        <button type="button" onclick={() => act("play_solar_flare")}>Draw Solar Flare</button>
      {:else if snapshot.state.phase === "flare_multiplier"}
        <div class="row">
          <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
          <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
          <button type="button" onclick={() => act("complete_flare_multiplier", { dice: [dieA, dieB] })}>Roll × move</button>
        </div>
      {:else}
        <p>Phase <code>{snapshot.state.phase}</code> — use API or extend the UI.</p>
      {/if}
    </section>

    <BoardMap players={snapshot.state.players} deeds={snapshot.state.deeds} />
  {/if}
</main>

<style>
  main {
    font-family: system-ui, sans-serif;
    max-width: 52rem;
    margin: 0 auto;
    padding: 1rem 1.25rem 3rem;
    color: #101828;
  }
  .hero h1 {
    margin-bottom: 0.25rem;
  }
  .panel {
    margin: 1.25rem 0;
    padding: 1rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.75rem;
    background: #f9fafb;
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
  input,
  select,
  button {
    font: inherit;
    padding: 0.35rem 0.5rem;
  }
  .meta {
    font-size: 0.9rem;
  }
  .error {
    color: #b42318;
  }
</style>