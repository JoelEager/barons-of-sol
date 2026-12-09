export const ROLL_DURATION_MS = 450;
export const DIE1_LOCK_MS = 330;
export const DIE2_LOCK_MS = 430;
const STEP_MS = 60;

export interface DieFrame {
  ms: number;
  face: number;
  locked: boolean;
}

function mix(seed: number): number {
  let x = seed | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Deterministic ratchet sequence ending on `finalFace` (1–6). */
export function ratchetFaceSequence(finalFace: number, seed: number): DieFrame[] {
  const goal = Math.min(6, Math.max(1, Math.round(finalFace)));
  const frames: DieFrame[] = [{ ms: 0, face: ((goal + 2) % 6) + 1, locked: false }];
  let t = 0;
  let face = frames[0].face;
  let step = 0;
  const lockMs = seed % 2 === 0 ? DIE1_LOCK_MS : DIE2_LOCK_MS;

  while (t < lockMs) {
    const delay = STEP_MS + step * 14;
    t += delay;
    if (t >= lockMs) break;
    step += 1;
    const bump = (mix(seed + step * 17) % 5) + 1;
    face = ((face - 1 + bump) % 6) + 1;
    frames.push({ ms: t, face, locked: false });
  }

  frames.push({ ms: lockMs, face: goal, locked: true });
  if (lockMs < ROLL_DURATION_MS) {
    frames.push({ ms: ROLL_DURATION_MS, face: goal, locked: true });
  }
  return frames;
}

export function faceAtTime(frames: DieFrame[], ms: number): { face: number; locked: boolean } {
  let current = frames[0];
  for (const frame of frames) {
    if (frame.ms > ms) break;
    current = frame;
  }
  return { face: current.face, locked: current.locked };
}

const FACE_PIPS: Record<number, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function pct(ms: number): number {
  return Math.min(100, Math.round((ms / ROLL_DURATION_MS) * 1000) / 10);
}

/** Opacity keyframes for one pip cell on a die (slots 0–8 in a 3×3 grid). */
export function pipOpacityKeyframes(frames: DieFrame[], pipSlot: number, animationName: string): string {
  const stops = frames.map((frame) => {
    const on = FACE_PIPS[frame.face]?.includes(pipSlot) ? 1 : 0;
    return `${pct(frame.ms)}% { opacity: ${on}; }`;
  });
  return `@keyframes ${animationName} { ${stops.join(" ")} }`;
}

export function rollAnimationCss(die1: number, die2: number): string {
  const seq1 = ratchetFaceSequence(die1, 0);
  const seq2 = ratchetFaceSequence(die2, 1);
  const chunks = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((slot) => [
    pipOpacityKeyframes(seq1, slot, `d1-p-${slot}`),
    pipOpacityKeyframes(seq2, slot, `d2-p-${slot}`),
  ]);
  chunks.push(`
@keyframes d1-lock-glow {
  0%, ${pct(DIE1_LOCK_MS - 1)}% { transform: scale(1); filter: drop-shadow(0 0 0 transparent); }
  ${pct(DIE1_LOCK_MS)}% { transform: scale(1.12); filter: drop-shadow(0 0 10px var(--lock-glow)); }
  ${pct(DIE1_LOCK_MS + 40)}% { transform: scale(1); filter: drop-shadow(0 0 6px var(--lock-glow)); }
  100% { transform: scale(1); filter: drop-shadow(0 0 0 transparent); }
}
@keyframes d2-lock-glow {
  0%, ${pct(DIE2_LOCK_MS - 1)}% { transform: scale(1); filter: drop-shadow(0 0 0 transparent); }
  ${pct(DIE2_LOCK_MS)}% { transform: scale(1.12); filter: drop-shadow(0 0 10px var(--lock-glow)); }
  ${pct(DIE2_LOCK_MS + 40)}% { transform: scale(1); filter: drop-shadow(0 0 6px var(--lock-glow)); }
  100% { transform: scale(1); filter: drop-shadow(0 0 0 transparent); }
}
`);
  return chunks.join("\n");
}