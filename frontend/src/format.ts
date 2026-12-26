/** Formats a number with thousands separators, e.g. 29,700. */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Counted noun label, e.g. "1 deed" or "4 deeds"; the plural defaults to `singular` + s. */
export function formatCount(count: number, singular: string, plural?: string): string {
  return `${formatNumber(count)} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}
