<script lang="ts">
  import { onMount, untrack } from "svelte";
  import ActionPanel from "../../src/actions/ActionPanel.svelte";
  import type { PublicState } from "../../src/api";

  export interface TradePanelPatch {
    gameState?: PublicState;
    playerId?: string;
    myTurn?: boolean;
    myMove?: boolean;
  }

  interface Seed {
    gameState: PublicState;
    playerId: string;
    myTurn: boolean;
    myMove?: boolean;
  }

  interface Props {
    seed: Seed;
    onReady?: (api: { patch: (next: TradePanelPatch) => void }) => void;
  }

  let { seed, onReady }: Props = $props();

  const initial = untrack(() => seed);
  let gameState = $state(initial.gameState);
  let playerId = $state(initial.playerId);
  let myTurn = $state(initial.myTurn);
  let myMove = $state(initial.myMove ?? initial.myTurn);

  onMount(() => {
    onReady?.({
      patch(next: TradePanelPatch) {
        if (next.gameState !== undefined) gameState = next.gameState;
        if (next.playerId !== undefined) playerId = next.playerId;
        if (next.myTurn !== undefined) myTurn = next.myTurn;
        if (next.myMove !== undefined) myMove = next.myMove;
      },
    });
  });
</script>

<ActionPanel
  {gameState}
  {playerId}
  {myTurn}
  {myMove}
  hasToken
  pickDice={() => null}
  act={() => {}}
/>