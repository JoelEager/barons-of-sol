// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import EventLogDrawer from "../../src/eventLog/EventLogDrawer.svelte";
import { EVENT_LOG_OPEN_KEY } from "../../src/config";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
  localStorage.clear();
});

const events = [
  { kind: "moved", player_id: "ada", node_id: "Mars", dice: [3, 4] },
];

function logHead(): HTMLElement {
  return document.querySelector<HTMLElement>(".log-head")!;
}

function chevron(): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(".log-head .chevron")!;
}

describe("event log drawer", () => {
  it("puts a chevron in the pinned header and drops the side tab", () => {
    rendered = mount(EventLogDrawer, {
      target: document.body,
      props: { open: true, events, names: { ada: "Ada" } },
    });
    flushSync();

    expect(document.querySelector(".tab")).toBeNull();
    expect(logHead().querySelector("h3")?.textContent).toBe("Event log");
    expect(chevron().getAttribute("aria-expanded")).toBe("true");
    expect(chevron().getAttribute("aria-label")).toBe("Collapse event log");
  });

  it("collapses to the corner box on a header click and keeps entries mounted", () => {
    rendered = mount(EventLogDrawer, {
      target: document.body,
      props: { open: true, events, names: { ada: "Ada" } },
    });
    flushSync();

    logHead().click();
    flushSync();

    expect(document.querySelector(".drawer")?.classList.contains("collapsed")).toBe(true);
    expect(document.querySelector(".log")?.classList.contains("collapsed")).toBe(true);
    expect(chevron().getAttribute("aria-expanded")).toBe("false");
    expect(chevron().getAttribute("aria-label")).toBe("Expand event log");
    expect(chevron().textContent).toBe("▸");
    expect(document.body.textContent).toContain("Ada rolled 3 + 4; moved to Mars");
    expect(localStorage.getItem(EVENT_LOG_OPEN_KEY)).toBe("0");
  });

  it("re-expands on a second header click and persists the preference", () => {
    rendered = mount(EventLogDrawer, {
      target: document.body,
      props: { open: false, events, names: { ada: "Ada" } },
    });
    flushSync();

    expect(document.querySelector(".drawer")?.classList.contains("collapsed")).toBe(true);

    logHead().click();
    flushSync();

    expect(document.querySelector(".drawer")?.classList.contains("collapsed")).toBe(false);
    expect(chevron().getAttribute("aria-expanded")).toBe("true");
    expect(chevron().textContent).toBe("▾");
    expect(localStorage.getItem(EVENT_LOG_OPEN_KEY)).toBe("1");
  });

  it("collapses via the chevron's keyboard click bubbling to the header", () => {
    rendered = mount(EventLogDrawer, {
      target: document.body,
      props: { open: true, events, names: { ada: "Ada" } },
    });
    flushSync();

    chevron().click();
    flushSync();

    expect(document.querySelector(".drawer")?.classList.contains("collapsed")).toBe(true);
  });
});
