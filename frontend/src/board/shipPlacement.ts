export interface ShipRingOffset {
  dx: number;
  dy: number;
}

export function shipRingOffset(index: number, total: number, deed: boolean): ShipRingOffset {
  if (total <= 1) return { dx: deed ? 26 : 22, dy: 0 };
  const distance = (deed ? 26 : 22) + Math.floor(index / 2) * 14;
  return { dx: index % 2 === 0 ? -distance : distance, dy: 0 };
}
