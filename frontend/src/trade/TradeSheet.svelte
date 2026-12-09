<script lang="ts">
  import { tick } from "svelte";
  import type { PublicState } from "../api";
  import { nodeLabel } from "../actions/actions";
  import { trapTabKey } from "../deeds/deedCardA11y";
  import { CURRENCY_NAME, FUEL_DEPOT_NAME } from "../config";
  import { playerDisplayName } from "../players/playerNames";
  import {
    MAX_TRADE_COUNTERS,
    declineReason,
    deedChecklist,
    livingPartners,
    openerArgs,
    parseCredits,
    parseTradeOffer,
    tradeImpact,
    validateTrade,
    viewerTerms,
    type TradeTerms,
  } from "./tradeModel";

  interface Props {
    open: boolean;
    intent: "compose" | "respond" | "counter";
    gameState: PublicState;
    viewerId: string;
    onClose: () => void;
    onDone: () => void;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let { open, intent, gameState, viewerId, onClose, onDone, act }: Props = $props();

  type Step = "partner" | "give" | "get" | "review";
  type Mode = "compose" | "respond" | "counter";

  let panelEl: HTMLDivElement | undefined = $state();
  let returnFocusEl: HTMLElement | null = null;
  let mode = $state<Mode>("compose");
  let step = $state<Step>("partner");
  let recipientId = $state("");
  let giveDeeds = $state<string[]>([]);
  let getDeeds = $state<string[]>([]);
  let giveCreditsText = $state("0");
  let getCreditsText = $state("0");
  let narrow = $state(false);
  let sessionKey = "";

  const offer = $derived(parseTradeOffer(gameState.pending ?? null));
  const me = $derived(gameState.players.find((player) => player.id === viewerId) ?? null);
  const partners = $derived(livingPartners(gameState.players, viewerId));
  const partnerId = $derived(
    mode === "compose" ? recipientId : offer ? (offer.opener_id === viewerId ? offer.partner_id : offer.opener_id) : "",
  );
  const partner = $derived(gameState.players.find((player) => player.id === partnerId) ?? null);
  const giveParsed = $derived(parseCredits(giveCreditsText));
  const getParsed = $derived(parseCredits(getCreditsText));
  const draft = $derived<TradeTerms>({
    giveDeeds,
    getDeeds,
    giveCredits: giveParsed ?? -1,
    getCredits: getParsed ?? -1,
  });
  const check = $derived(
    validateTrade({
      viewerId,
      partnerId,
      partnerEliminated: partner?.eliminated ?? false,
      declines: gameState.trade_declines,
      terms: {
        ...draft,
        giveCredits: giveParsed ?? 0,
        getCredits: getParsed ?? 0,
      },
      viewerDeedIds: deedIds(viewerId),
      partnerDeedIds: deedIds(partnerId),
      viewerCredits: me?.credits ?? 0,
      partnerCredits: partner?.credits ?? 0,
    }),
  );
  const creditError = $derived(
    giveParsed === null || getParsed === null ? "Credits must be a non-negative whole number" : "",
  );
  const problem = $derived(creditError || (check.ok ? "" : check.reason));
  const impact = $derived(
    tradeImpact({
      deeds: gameState.deeds,
      youId: viewerId,
      themId: partnerId,
      youGiveDeeds: giveDeeds,
      youGetDeeds: getDeeds,
      youGiveCredits: Math.max(0, giveParsed ?? 0),
      youGetCredits: Math.max(0, getParsed ?? 0),
      youCredits: me?.credits ?? 0,
      themCredits: partner?.credits ?? 0,
    }),
  );
  const steps = $derived<Step[]>(mode === "compose" ? ["partner", "give", "get", "review"] : ["give", "get", "review"]);
  const title = $derived(mode === "counter" ? "Counter trade" : mode === "respond" ? "Trade offer" : "Trade");

  function deedIds(playerId: string): string[] {
    return Object.entries(gameState.deeds)
      .filter(([, held]) => held.owner_id === playerId)
      .map(([nodeId]) => nodeId);
  }

  function offerSession(): string {
    if (!offer) return "compose";
    return [
      intent,
      offer.acting_id,
      offer.counters_used,
      offer.give_deeds.join(","),
      offer.give_credits,
      offer.get_deeds.join(","),
      offer.get_credits,
    ].join("|");
  }

  function loadDraft(next: Mode) {
    mode = next;
    step = next === "compose" ? "partner" : "give";
    if (next === "compose" || !offer) {
      recipientId = partners.find((player) => !declineReason(gameState.trade_declines, player.id))?.id ?? "";
      giveDeeds = [];
      getDeeds = [];
      giveCreditsText = "0";
      getCreditsText = "0";
      return;
    }
    const terms = viewerTerms(offer, viewerId);
    recipientId = offer.opener_id === viewerId ? offer.partner_id : offer.opener_id;
    giveDeeds = terms.giveDeeds;
    getDeeds = terms.getDeeds;
    giveCreditsText = String(terms.giveCredits);
    getCreditsText = String(terms.getCredits);
    if (next === "respond") {
      giveDeeds = terms.giveDeeds;
      getDeeds = terms.getDeeds;
    }
  }

  function toggle(list: "give" | "get", nodeId: string) {
    const current = list === "give" ? giveDeeds : getDeeds;
    const next = current.includes(nodeId)
      ? current.filter((id) => id !== nodeId)
      : [...current, nodeId];
    if (list === "give") giveDeeds = next;
    else getDeeds = next;
  }

  function onKeydown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (panelEl) trapTabKey(event, panelEl);
  }

  function submit() {
    if (problem || !check.ok || giveParsed === null || getParsed === null) return;
    const terms: TradeTerms = {
      giveDeeds,
      getDeeds,
      giveCredits: giveParsed,
      getCredits: getParsed,
    };
    if (mode === "compose") {
      void act("propose_trade", { recipient_id: partnerId, ...openerArgs(viewerId, viewerId, terms) });
    } else if (offer) {
      void act("counter_trade", openerArgs(viewerId, offer.opener_id, terms));
    }
    sessionKey = "";
    onDone();
  }

  function respond(action: "accept_trade" | "decline_trade") {
    void act(action);
    sessionKey = "";
    onDone();
  }

  /** The action card is transformed, which would trap a fixed dialog inside it. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        node.remove();
      },
    };
  }

  const stepName: Record<Step, string> = {
    partner: "Partner",
    give: "Give",
    get: "Get",
    review: "Review",
  };

  $effect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 900px)");
    const apply = () => {
      narrow = media.matches;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  });

  $effect(() => {
    if (!open) return;
    returnFocusEl = document.activeElement as HTMLElement | null;
    void tick().then(() => panelEl?.querySelector<HTMLElement>("button.close-btn")?.focus());
    return () => {
      returnFocusEl?.focus?.();
      returnFocusEl = null;
    };
  });

  $effect(() => {
    if (!open) return;
    const key = offerSession();
    if (sessionKey === key) return;
    sessionKey = key;
    loadDraft(intent);
  });
</script>

<svelte:window onkeydown={open ? onKeydown : undefined} />

{#if open}
  <div class="trade-layer" use:portal>
  <button type="button" class="backdrop" aria-label="Close trade" onclick={onClose}></button>
  <div
    bind:this={panelEl}
    class="sheet bos-panel"
    class:narrow
    role="dialog"
    aria-modal="true"
    aria-labelledby="trade-title"
  >
    <header class="sheet-head">
      <div class="title-row">
        <h2 id="trade-title" class="bos-display">{title}</h2>
        <button type="button" class="close-btn bos-btn" onclick={onClose} aria-label="Close trade">✕</button>
      </div>
      {#if narrow && mode !== "respond"}
        <ol class="step-nav" aria-label="Trade steps">
          {#each steps as item (item)}
            <li class:current={item === step} aria-current={item === step ? "step" : undefined}>
              {stepName[item]}
            </li>
          {/each}
        </ol>
      {/if}
    </header>

    <div class="sheet-body">
      {#if mode === "respond" && offer}
        <p class="counter-line">Counter {offer.counters_used} of {MAX_TRADE_COUNTERS}</p>
        <p>
          {playerDisplayName(offer.opener_id, gameState.players)} opened this trade with {playerDisplayName(offer.partner_id, gameState.players)}.
        </p>
        {@render sideSummary("You give", giveDeeds, giveParsed ?? 0)}
        {@render sideSummary("You get", getDeeds, getParsed ?? 0)}
        {@render impactBox()}
        <div class="row">
          <button type="button" class="primary" onclick={() => respond("accept_trade")}>Accept</button>
          {#if offer.counters_used < MAX_TRADE_COUNTERS}
            <button type="button" onclick={() => loadDraft("counter")}>Counter</button>
          {/if}
          <button type="button" onclick={() => respond("decline_trade")}>Decline</button>
        </div>
      {:else if narrow}
        {#if step === "partner"}
          {@render partnerPicker()}
        {:else if step === "give"}
          {@render deedPicker("You give", "give", viewerId)}
        {:else if step === "get"}
          {@render deedPicker("You get", "get", partnerId)}
        {:else}
          {@render review()}
        {/if}
        {#if step !== "review"}
          {@render impactBox()}
        {/if}
      {:else}
        {#if mode === "compose"}
          <div class="partner-row">
            {@render partnerPicker()}
          </div>
        {/if}
        <div class="party-columns">
          {@render deedPicker("You give", "give", viewerId)}
          {@render deedPicker("You get", "get", partnerId)}
        </div>
        <div class="impact-row">
          {@render review()}
        </div>
      {/if}
    </div>

    {#if mode !== "respond"}
      <footer class="summary">
        <p>
          Give {giveDeeds.length} {giveDeeds.length === 1 ? "deed" : "deeds"}, {giveParsed ?? 0} {CURRENCY_NAME}
          · Get {getDeeds.length} {getDeeds.length === 1 ? "deed" : "deeds"}, {getParsed ?? 0} {CURRENCY_NAME}
        </p>
        <div class="row">
          {#if narrow}
            <button type="button" disabled={step === steps[0]} onclick={() => step = steps[Math.max(0, steps.indexOf(step) - 1)]}>Back</button>
          {/if}
          {#if narrow && step !== "review"}
            <button type="button" class="primary" onclick={() => step = steps[Math.min(steps.length - 1, steps.indexOf(step) + 1)]}>Next</button>
          {:else}
            <button type="button" class="primary" disabled={Boolean(problem)} onclick={submit}>
              {mode === "counter" ? "Send counter" : "Offer trade"}
            </button>
          {/if}
        </div>
      </footer>
    {/if}
  </div>
  </div>
{/if}

{#snippet partnerPicker()}
  <label class="field">
    <span>Partner</span>
    <select bind:value={recipientId}>
      <option value="">Choose a player</option>
      {#each partners as player (player.id)}
        {@const reason = declineReason(gameState.trade_declines, player.id)}
        <option value={player.id} disabled={Boolean(reason)}>
          {player.name}{reason ? ` — ${reason}` : ""}
        </option>
      {/each}
    </select>
  </label>
  {#if recipientId && declineReason(gameState.trade_declines, recipientId)}
    <p class="problem">{declineReason(gameState.trade_declines, recipientId)}</p>
  {/if}
{/snippet}

{#snippet deedPicker(heading: string, list: "give" | "get", ownerId: string)}
  <section class="block">
    <h3>{heading}</h3>
    {#if !ownerId}
      <p class="muted">Choose a partner first.</p>
    {:else}
      {@const groups = deedChecklist(ownerId, gameState.deeds)}
      {#if groups.length === 0}
        <p class="muted">No deeds.</p>
      {:else}
        {#each groups as group (group.id)}
          {#if narrow}
            <details class="group">
              <summary><span class="swatch" style={`background:${group.color}`}></span>{group.name}</summary>
              {@render deedRows(group, list)}
            </details>
          {:else}
            <details class="group" open>
              <summary><span class="swatch" style={`background:${group.color}`}></span>{group.name}</summary>
              {@render deedRows(group, list)}
            </details>
          {/if}
        {/each}
      {/if}
    {/if}
    {#if list === "give"}
      <label class="field credits">
        <span>Credits you give</span>
        <input type="text" inputmode="numeric" bind:value={giveCreditsText} />
      </label>
    {:else}
      <label class="field credits">
        <span>Credits you get</span>
        <input type="text" inputmode="numeric" bind:value={getCreditsText} />
      </label>
    {/if}
  </section>
{/snippet}

{#snippet deedRows(group: ReturnType<typeof deedChecklist>[number], list: "give" | "get")}
  <ul>
    {#each group.deeds as deed (deed.nodeId)}
      <li>
        <label class="deed-row">
          <input
            type="checkbox"
            checked={list === "give" ? giveDeeds.includes(deed.nodeId) : getDeeds.includes(deed.nodeId)}
            onchange={() => toggle(list, deed.nodeId)}
          />
          <span>{deed.label}</span>
          {#if deed.hasStation}<span class="tag">{FUEL_DEPOT_NAME}</span>{/if}
          {#if deed.syndicateValue !== null}
            <span class="value">Syndicate {deed.syndicateValue} {CURRENCY_NAME}</span>
          {/if}
        </label>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet sideSummary(heading: string, deeds: string[], credits: number)}
  <p>
    <strong>{heading}:</strong>
    {deeds.length
      ? deeds.map((id) => `${nodeLabel(id)}${gameState.deeds[id]?.has_station ? ` (${FUEL_DEPOT_NAME})` : ""}`).join(", ")
      : "no deeds"}
    · {credits} {CURRENCY_NAME}
  </p>
{/snippet}

{#snippet review()}
  {@render impactBox()}
  {#if problem}<p class="problem" role="status">{problem}</p>{/if}
{/snippet}

{#snippet impactBox()}
  <section class="impact" aria-label="Trade impact">
    <h3>Impact</h3>
    {#each [impact.you, impact.them] as party (party.playerId)}
      <p>
        <strong>{playerDisplayName(party.playerId, gameState.players) || "—"}</strong>
        {party.creditsBefore} → {party.creditsAfter} {CURRENCY_NAME}
      </p>
      {#each party.groups as group (group.groupId)}
        <p class="group-line">
          {group.groupName}: {group.beforeCount} {group.beforeCount === 1 ? "deed" : "deeds"}, rent {group.beforeRent}
          → {group.afterCount} {group.afterCount === 1 ? "deed" : "deeds"}, rent {group.afterRent}
        </p>
      {/each}
    {/each}
  </section>
{/snippet}

<style>
  .trade-layer {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .backdrop {
    position: absolute;
    inset: 0;
    border: none;
    padding: 0;
    margin: 0;
    background: rgba(4, 8, 16, 0.55);
    cursor: default;
  }
  .sheet {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(64rem, calc(100vw - 1.25rem));
    max-height: min(92dvh, 46rem);
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }
  .sheet.narrow {
    inset: 0;
    width: auto;
    max-height: none;
    height: auto;
    transform: none;
    border-radius: 0;
  }
  .sheet-head {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.65rem 0.75rem 0.5rem;
    border-bottom: 1px solid var(--bos-border);
  }
  .title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .step-nav {
    display: flex;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.75rem;
  }
  .step-nav li {
    min-height: 44px;
    display: flex;
    align-items: center;
    padding: 0 0.45rem;
    border-radius: 999px;
    color: var(--bos-text-muted);
  }
  .step-nav li.current {
    color: #0b1020;
    background: var(--bos-neon-cyan, #7ee7ff);
    font-weight: 700;
  }
  .sheet-head h2 {
    margin: 0;
    font-size: 1rem;
  }
  .close-btn {
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0;
  }
  .sheet-body {
    overflow-y: auto;
    flex: 1;
    min-height: 0;
    padding: 0.75rem 0.85rem 1rem;
    font-size: 0.9rem;
  }
  .summary {
    flex-shrink: 0;
    padding: 0.55rem 0.85rem 0.7rem;
    border-top: 1px solid var(--bos-border);
    background: var(--bos-bg-panel-solid, #101826);
  }
  .summary p {
    margin: 0 0 0.35rem;
    font-size: 0.82rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0.35rem 0 0.75rem;
  }
  .party-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 1rem;
    align-items: start;
  }
  .partner-row,
  .impact-row {
    max-width: 32rem;
    margin: 0 auto;
  }
  .block h3,
  .impact h3 {
    margin: 0.4rem 0;
    font-size: 0.92rem;
  }
  .group {
    margin: 0.25rem 0 0.5rem;
  }
  .group summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    cursor: pointer;
  }
  .swatch {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 2px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .deed-row {
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .tag,
  .value {
    font-size: 0.75rem;
    color: var(--bos-text-muted);
  }
  .impact {
    margin-top: 0.75rem;
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    background: rgba(8, 14, 28, 0.45);
  }
  .impact p,
  .counter-line {
    margin: 0.2rem 0;
  }
  .group-line {
    padding-left: 0.6rem;
    color: var(--bos-text-muted);
  }
  .problem {
    color: var(--bos-danger, #ff8a8a);
    margin: 0.35rem 0;
  }
  .muted {
    margin: 0.2rem 0 0.5rem;
    color: var(--bos-text-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-top: 0.65rem;
  }
  select,
  input,
  button {
    font: inherit;
    min-height: 44px;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    padding: 0.35rem 0.55rem;
  }
  button.primary {
    background: linear-gradient(180deg, #ff8a4a 0%, var(--bos-accent) 100%);
    color: #0b1020;
    font-weight: 700;
  }
  button:disabled {
    opacity: 0.55;
  }
  button:focus-visible,
  select:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--bos-focus);
    outline-offset: 2px;
  }
</style>
