import { ROCKET_PATH } from "./nodeMarkers";

export const BREAKUP_DURATION_MS = 1600;
export const BREAKUP_SPLIT_MS = 400;

export const ROCKET_PIECES = {
  nose: "M0,-13 L3.2,-4 L-3.2,-4 Z",
  hull: "M3.2,-4 L3.2,3.2 L-3.2,3.2 L-3.2,-4 Z",
  finR: "M3.2,3.2 L6.8,8.8 L2.3,7.2 Z",
  finL: "M-3.2,3.2 L-6.8,8.8 L-2.3,7.2 Z",
  nozzle: "M2.3,7.2 L2.3,10.4 L-2.3,10.4 L-2.3,7.2 Z",
} as const;

export const INTACT_ROCKET_PATH = ROCKET_PATH;

export interface BreakupPieceMotion {
  id: keyof typeof ROCKET_PIECES;
  path: string;
  dx: number;
  dy: number;
  spinDeg: number;
}

export interface BreakupSpark {
  dx: number;
  dy: number;
  delayPct: number;
}

function mix(seed: number): number {
  let x = seed | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

function unitDirection(angleDeg: number): { dx: number; dy: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { dx: Math.cos(rad), dy: Math.sin(rad) };
}

const PIECE_ANGLES: Record<keyof typeof ROCKET_PIECES, number> = {
  nose: -90,
  hull: 0,
  finR: 55,
  finL: 125,
  nozzle: 90,
};

/** Deterministic drift (10–18 units) and spin per rocket fragment. */
export function breakupPieceMotions(seed: number): BreakupPieceMotion[] {
  return (Object.keys(ROCKET_PIECES) as Array<keyof typeof ROCKET_PIECES>).map((id, index) => {
    const rand = mix(seed + index * 29 + 11);
    const distance = 10 + (rand % 900) / 100;
    const angle = PIECE_ANGLES[id] + ((rand % 50) - 25);
    const { dx, dy } = unitDirection(angle);
    const spinDeg = ((rand % 180) - 90) * 2;
    return {
      id,
      path: ROCKET_PIECES[id],
      dx: dx * distance,
      dy: dy * distance,
      spinDeg,
    };
  });
}

export function breakupSparks(seed: number): BreakupSpark[] {
  return [0, 1, 2, 3].map((index) => {
    const rand = mix(seed + index * 41 + 3);
    const angle = rand % 360;
    const dist = 6 + (rand % 600) / 100;
    const { dx, dy } = unitDirection(angle);
    return {
      dx: dx * dist,
      dy: dy * dist,
      delayPct: 25 + (rand % 15),
    };
  });
}

function pct(ms: number): number {
  return Math.round((ms / BREAKUP_DURATION_MS) * 1000) / 10;
}

const SPLIT_PCT = pct(BREAKUP_SPLIT_MS);

export function breakupAnimationCss(
  instanceId: string,
  shipColor: string,
  seed: number,
): string {
  const pieces = breakupPieceMotions(seed);
  const sparks = breakupSparks(seed);
  const chunks: string[] = [];

  chunks.push(`
@keyframes ${instanceId}-hull {
  0%, ${SPLIT_PCT - 0.1}% {
    opacity: 1;
    filter: none;
    transform: none;
  }
  8% { opacity: 0.3; }
  16% { opacity: 1; }
  20% { opacity: 0.35; }
  24% { opacity: 1; }
  ${SPLIT_PCT}% {
    opacity: 1;
    filter: brightness(2.6) drop-shadow(0 0 10px ${shipColor});
    transform: scale(1.05);
  }
  ${SPLIT_PCT + 2}% {
    opacity: 0;
    filter: none;
    transform: scale(1);
  }
  100% { opacity: 0; }
}
`);

  for (const piece of pieces) {
    chunks.push(`
@keyframes ${instanceId}-piece-${piece.id} {
  0%, ${SPLIT_PCT - 0.1}% {
    opacity: 0;
    transform: translate(0, 0) rotate(0deg);
  }
  ${SPLIT_PCT}% {
    opacity: 1;
    transform: translate(0, 0) rotate(0deg);
  }
  100% {
    opacity: 0;
    transform: translate(${piece.dx.toFixed(2)}px, ${piece.dy.toFixed(2)}px) rotate(${piece.spinDeg.toFixed(1)}deg);
  }
}
`);
  }

  for (let i = 0; i < sparks.length; i++) {
    const spark = sparks[i];
    chunks.push(`
@keyframes ${instanceId}-spark-${i} {
  0%, ${spark.delayPct - 0.1}% {
    opacity: 0;
    transform: translate(0, 0) scale(0.6);
  }
  ${spark.delayPct}% {
    opacity: 1;
    transform: translate(0, 0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(${spark.dx.toFixed(2)}px, ${spark.dy.toFixed(2)}px) scale(0.2);
  }
}
`);
  }

  return chunks.join("\n");
}