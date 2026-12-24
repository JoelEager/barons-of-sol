import type { DeedRow } from "../api";

export function cloneDeeds(deeds: Record<string, DeedRow>): Record<string, DeedRow> {
  return Object.fromEntries(
    Object.entries(deeds).map(([nodeId, deed]) => [nodeId, { ...deed }]),
  );
}
