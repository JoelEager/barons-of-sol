<script lang="ts">
  import type { PublicState } from "../api";
  import { BANK_NAME, FLARE_CARDS } from "../config";
  import { cardIdOf, type Pending } from "../pending";
  import { playerDisplayName } from "../players/playerNames";
  import { nodeLabel } from "../board/nodeNames";
  import { ownedDeedIds, stealTargets, unownedDeedIds } from "./actions";
  import FlareCard from "./FlareCard.svelte";

  interface Props {
    phase: "solar_flare" | "flare_multiplier" | "choose_flare_deed";
    pending: Pending | null;
    gameState: PublicState;
    playerId: string;
    pickDice: () => [number, number] | null;
    act: (action: string, args?: Record<string, unknown>) => void | Promise<void>;
  }

  let { phase, pending, gameState, playerId, pickDice, act }: Props = $props();

  let deedPickNode = $state("");

  const flareCardId = $derived(cardIdOf(pending));
  const myDeeds = $derived(ownedDeedIds(playerId, gameState.deeds));
  const stealList = $derived(stealTargets(playerId, gameState.deeds));
  const claimable = $derived(unownedDeedIds(gameState.deeds));

  interface DeedPick {
    prompt: string;
    button: string;
    options: { value: string; label: string }[];
  }

  const deedPick = $derived.by((): DeedPick | null => {
    const card = flareCardId ? FLARE_CARDS[flareCardId] : undefined;
    if (card?.kind === "lose_syndicate") {
      return {
        prompt: `Return one of your deeds to ${BANK_NAME}.`,
        button: "Return deed",
        options: myDeeds.map((nodeId) => ({ value: nodeId, label: nodeLabel(nodeId) })),
      };
    }
    if (card?.kind === "win_syndicate") {
      return {
        prompt: "Claim an unowned deed for free.",
        button: "Claim deed",
        options: claimable.map((nodeId) => ({ value: nodeId, label: nodeLabel(nodeId) })),
      };
    }
    if (card?.kind === "win_player") {
      return {
        prompt: "Steal a deed from another player.",
        button: "Steal deed",
        options: stealList.map((row) => ({
          value: row.nodeId,
          label: `${playerDisplayName(row.victimId, gameState.players)} — ${nodeLabel(row.nodeId)}`,
        })),
      };
    }
    return null;
  });
</script>

<FlareCard cardId={flareCardId} />
{#if phase === "solar_flare"}
  <div class="row">
    <button type="button" onclick={() => act("play_solar_flare")}>Continue</button>
  </div>
{:else if phase === "flare_multiplier"}
  <div class="row">
    <button
      type="button"
      onclick={() => {
        const dice = pickDice();
        void act("complete_flare_multiplier", dice ? { dice } : {});
      }}>Roll × move</button>
  </div>
{:else if deedPick}
  <p>{deedPick.prompt}</p>
  <div class="row">
    <select bind:value={deedPickNode}>
      <option value="">Pick deed</option>
      {#each deedPick.options as option (option.value)}
        <option value={option.value}>{option.label}</option>
      {/each}
    </select>
    <button
      type="button"
      disabled={!deedPickNode}
      onclick={() => act("choose_flare_deed", { node_id: deedPickNode })}
    >{deedPick.button}</button>
  </div>
{/if}
