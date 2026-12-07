/** When to auto-open the How to Play sheet on first visit (in-game only, never interrupting mid-action). */
export function shouldAutoOpenHowToPlay(opts: {
  seenHowToPlay: boolean;
  inGame: boolean;
  phase: string;
  myTurn: boolean;
}): boolean {
  if (opts.seenHowToPlay || !opts.inGame) return false;
  const phase = opts.phase;
  if (phase === "game_over") return true;
  if (!opts.myTurn) return true;
  return phase === "pre_roll" || phase === "post_roll";
}
