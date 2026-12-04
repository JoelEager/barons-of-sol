import { describe, expect, it } from "vitest";
import { shouldScrollToNewEvents } from "../src/game/eventLogScroll";

describe("event log auto-scroll", () => {
  it("scrolls only when the event count grows", () => {
    expect(shouldScrollToNewEvents(3, 3)).toBe(false);
    expect(shouldScrollToNewEvents(3, 5)).toBe(true);
    expect(shouldScrollToNewEvents(0, 0)).toBe(false);
    expect(shouldScrollToNewEvents(0, 1)).toBe(true);
  });
});