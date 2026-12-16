<script lang="ts">
  import type { PublicState } from "../api";
  import { cardIdOf, type ChooseMovePending } from "../pending";
  import { landingOptions } from "./actions";
  import FlareCard from "./FlareCard.svelte";

  interface Props {
    pending: ChooseMovePending | null;
    gameState: PublicState;
    playerId: string;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let { pending, gameState, playerId, act }: Props = $props();

  const flareCardId = $derived(cardIdOf(pending));
  const landings = $derived(
    landingOptions(pending?.destinations ?? [], gameState.deeds, playerId),
  );
</script>

{#if flareCardId}<FlareCard cardId={flareCardId} />{/if}
<p class="label">Choose where to land.</p>
<div class="row">
  {#each landings as dest (dest.nodeId)}
    <button
      type="button"
      onclick={() => act("choose_destination", { destination_id: dest.nodeId })}
    >
      Land at {dest.label}
      {#if dest.hint}<span class="dest-hint">{dest.hint}</span>{/if}
    </button>
  {/each}
</div>
