/** Auto-scroll only when new events were appended, not on every poll refresh. */
export function shouldScrollToNewEvents(previousCount: number, nextCount: number): boolean {
  return nextCount > previousCount && nextCount > 0;
}