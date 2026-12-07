<script lang="ts">
  import { FLARE_CARDS, FLARE_DECK_NAME } from "../config";
  import { flareEffectText } from "./actions";

  interface Props {
    cardId?: string;
  }

  let { cardId }: Props = $props();

  const card = $derived(cardId ? FLARE_CARDS[cardId] : undefined);
</script>

<article class="flare-card" aria-label={`${FLARE_DECK_NAME} card`}>
  <p class="deck">{FLARE_DECK_NAME}</p>
  <h3 class="flare-title bos-display">{card?.title ?? FLARE_DECK_NAME}</h3>
  {#if card}
    {#if flareEffectText(card)}<p class="effect">{flareEffectText(card)}</p>{/if}
    <p class="flavor">{card.flavor}</p>
  {/if}
</article>

<style>
  .flare-card {
    border: 1px solid var(--bos-border-strong);
    border-radius: var(--bos-radius-md);
    background: rgba(12, 20, 36, 0.92);
    padding: 0.55rem 0.7rem;
    max-width: 20rem;
  }
  .deck {
    margin: 0;
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--bos-text-dim);
  }
  .flare-title {
    margin: 0.15rem 0 0;
    font-size: 0.95rem;
    color: var(--bos-accent);
  }
  .effect {
    margin: 0.35rem 0 0;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--bos-text);
  }
  .flavor {
    margin: 0.3rem 0 0;
    font-size: 0.78rem;
    color: var(--bos-text-muted);
    border-left: 2px solid var(--bos-border);
    padding-left: 0.45rem;
  }
</style>
