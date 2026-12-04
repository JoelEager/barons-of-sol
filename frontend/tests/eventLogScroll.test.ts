// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import EventLog from "../src/game/EventLog.svelte";
import { shouldScrollToNewEvents } from "../src/game/eventLogScroll";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

describe("event log auto-scroll", () => {
  it("scrolls only when the event count grows", () => {
    expect(shouldScrollToNewEvents(3, 3)).toBe(false);
    expect(shouldScrollToNewEvents(3, 5)).toBe(true);
    expect(shouldScrollToNewEvents(0, 0)).toBe(false);
    expect(shouldScrollToNewEvents(0, 1)).toBe(true);
  });

  it("lets the header scroll away and displays manual dice rolls", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "moved", player_id: "ada", node_id: "Mars", dice: [3, 4] },
          { kind: "choose_move", player_id: "ada", dice: [2, 5] },
        ],
        names: { ada: "Ada" },
      },
    });
    flushSync();

    const heading = document.querySelector("h3")!;
    expect(getComputedStyle(heading).position).not.toBe("sticky");
    expect(document.querySelector(".log")?.scrollHeight).toBeGreaterThanOrEqual(
      document.querySelector(".log")?.clientHeight ?? 0,
    );
    const entries = [...document.querySelectorAll("li")].map((row) => row.textContent);
    expect(entries).toContain("Ada rolled 3 + 4; moved to Mars");
    expect(entries).toContain("Ada rolled 2 + 5; choose a landing");
  });
});