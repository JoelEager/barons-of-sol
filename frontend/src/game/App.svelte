<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import BoardMap from "./BoardMap.svelte";
  import EventLog from "./EventLog.svelte";
  import {
    createGame,
    fetchConfig,
    fetchGame,
    joinGame,
    sendAction,
    type GameSnapshot,
    type Pending,
  } from "./api";

  const STORAGE_KEY = "barons-of-sol-session";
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
  let destination = $state("");
  let hostCount = $state(2);
  let devDiceAvailable = $state(false);
  let diceOverride = $state(false);
  let copyHint = $state("");
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  const nameMap = $derived(
    Object.fromEntries(
      (snapshot?.state.players ?? []).map((row) => [row.id, row.name] as const),
    ),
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
    try {
      diceOverride = localStorage.getItem(DICE_OVERRIDE_KEY) === "1";
    } catch {
      diceOverride = false;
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

  function saveSession() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ gameId, playerId, token }));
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
      const players = ALL_SEATS.slice(0, hostCount);
      const names = Object.fromEntries(players.map((id) => [id, id.charAt(0).toUpperCase() + id.slice(1)]));
      const created = await createGame(players, names);
      gameId = created.gameId;
      const first = players[0];
      playerId = first;
      token = created.seats?.find((seat) => seat.playerId === first)?.token ?? "";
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
    snapshot?.state.currentPlayerId === playerId &&
      !busy &&
      snapshot?.state.phase !== "game_over",
  );

  const pending = $derived((snapshot?.state.pending ?? null) as Pending | null);

  const chooseDestinations = $derived(
    pending?.kind === "choose_move" && Array.isArray(pending.destinations)
      ? (pending.destinations as string[])
      : [],
  );

  const showDiceInputs = $derived(devDiceAvailable && diceOverride);

  onMount(() => {
    loadSession();
    readQuery();
    void fetchConfig().then((cfg) => {
      devDiceAvailable = cfg.devDiceOverride;
    });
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

  {#if winner}
    <section class="game-over" role="status">
      <h2>Game over</h2>
      <p><strong>{winner.name}</strong> wins. The Syndicate collects whatever remains.</p>
    </section>
  {/if}

  <section class="panel">
    <h2>Lobby</h2>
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
    <div class="row">
      <label>
        Game code
        <input bind:value={gameId} autocomplete="off" />
      </label>
      <label>
        Seat
        <select bind:value={playerId}>
          {#each ALL_SEATS as seat}
            <option value={seat}>{seat}</option>
          {/each}
        </select>
      </label>
      <button type="button" disabled={busy || !gameId} onclick={resumeGame}>Join / resume</button>
    </div>
    {#if gameId}
      <div class="invite">
        <p class="meta">Share this link so another seat can join in a new tab:</p>
        <code class="link">{joinUrl || gameId}</code>
        <button type="button" class="small" onclick={copyJoinLink}>Copy join link</button>
        {#if copyHint}<p class="hint">{copyHint}</p>{/if}
      </div>
    {/if}
    {#if devDiceAvailable}
      <label class="inline">
        <input
          type="checkbox"
          checked={diceOverride}
          onchange={(event) => setDiceOverride((event.currentTarget as HTMLInputElement).checked)}
        />
        Dev dice override (local play only)
      </label>
    {/if}
    {#if snapshot}
      <p class="meta">
        Version {snapshot.version} · phase <code>{snapshot.state.phase}</code> · turn{" "}
        <strong>{snapshot.state.currentPlayerId}</strong>
        {#if myTurn}(your move){/if}
      </p>
    {/if}
    {#if error}<p class="error">{error}</p>{/if}
  </section>

  {#if snapshot && snapshot.state.phase !== "game_over"}
    <section class="panel">
      <h2>Your turn</h2>
      {#if !myTurn}
        <p>Waiting for {snapshot.state.currentPlayerId}.</p>
      {:else if snapshot.state.phase === "pre_roll" || snapshot.state.phase === "post_roll"}
        <div class="row">
          {#if showDiceInputs}
            <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
            <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
          {/if}
          <button
            type="button"
            onclick={() => {
              const dice = pickDice();
              void act("roll", { dice });
            }}
          >Roll</button>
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
      {:else if snapshot.state.phase === "debt"}
        <p>Debt: {(pending?.amount as number) ?? 0} Credits to {(pending?.creditor_id as string) ?? "?"}.</p>
        <div class="row">
          <button type="button" onclick={() => act("sell_tokens", { count: 1 })}>Sell token</button>
          <button type="button" onclick={() => act("declare_bankruptcy")}>Bankruptcy</button>
        </div>
      {:else if snapshot.state.phase === "stranded"}
        <p>Ship stranded — remove from play.</p>
        <button type="button" onclick={() => act("resolve_stranded")}>Resolve stranding</button>
      {:else if snapshot.state.phase === "solar_flare"}
        <button type="button" onclick={() => act("play_solar_flare")}>Draw Solar Flare</button>
      {:else if snapshot.state.phase === "flare_multiplier"}
        <div class="row">
          {#if showDiceInputs}
            <label>Die <input type="number" min="1" max="6" bind:value={dieA} /></label>
            <label>Die <input type="number" min="1" max="6" bind:value={dieB} /></label>
          {/if}
          <button
            type="button"
            onclick={() => {
              const dice = pickDice();
              void act("complete_flare_multiplier", { dice });
            }}
          >Roll × move</button>
        </div>
      {:else}
        <p>Phase <code>{snapshot.state.phase}</code>.</p>
      {/if}
    </section>
  {/if}

  {#if snapshot}
    <EventLog events={snapshot.state.log ?? []} names={nameMap} />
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
  .game-over {
    margin: 1rem 0;
    padding: 1rem 1.25rem;
    border-radius: 0.75rem;
    background: #ecfdf3;
    border: 1px solid #12b76a;
  }
  .invite {
    margin-top: 0.75rem;
  }
  .link {
    display: block;
    word-break: break-all;
    font-size: 0.8rem;
    margin: 0.35rem 0;
    padding: 0.35rem;
    background: #fff;
    border-radius: 0.35rem;
  }
  .hint {
    font-size: 0.8rem;
    color: #027a48;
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
    margin-top: 0.75rem;
  }
  input,
  select,
  button {
    font: inherit;
    padding: 0.35rem 0.5rem;
  }
  button.small {
    font-size: 0.85rem;
  }
  .meta {
    font-size: 0.9rem;
  }
  .error {
    color: #b42318;
  }
</style>