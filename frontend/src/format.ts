/** Formats a number with thousands separators, e.g. 29,700. */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}
