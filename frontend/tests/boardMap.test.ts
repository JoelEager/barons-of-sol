// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardMap from "../src/game/BoardMap.svelte";
import BoardMapHarness from "./BoardMapHarness.svelte";
import type { PlayerRow } from "../src/game/api";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function pointer(target: Element, type: string, x = 0, y = x) {
  const event = new Event(type, { bubbles: true });
  Object.defineProperties(event, {
    button: { value: 0 },
    clientX: { value: x },
    clientY: { value: y },
    pointerId: { value: 1 },
  });
  target.dispatchEvent(event);
}

function renderMap(onPickLanding = vi.fn()) {
  rendered = mount(BoardMap, {
    target: document.body,
    props: {
      players: [],
      deeds: {},
      landingChoices: ["Mars"],
      canPickLanding: true,
      onPickLanding,
    },
  });
  flushSync();
  const svg = document.querySelector("svg.board") as SVGSVGElement;
  const marker = document.querySelector(".node.clickable circle") as SVGCircleElement;
  return { svg, marker, onPickLanding };
}

function ship(node_id: string): PlayerRow {
  return {
    id: "ada",
    name: "Ada",
    node_id,
    credits: 1995,
    fuel: 20,
    unplaced_stations: 0,
    eliminated: false,
  };
}

function shipNode(): string {
  const match = document.querySelector(".ships > g")?.getAttribute("transform") ?? "";
  return /translate\(([-\d.]+) ([-\d.]+)\)/.exec(match)?.slice(1).join(",") ?? match;
}

describe("ship animation", () => {
  it("keeps the ship at its origin on the first frame of a move", async () => {
    const harness = mount(BoardMapHarness, { target: document.body });
    rendered = harness as ReturnType<typeof mount>;
    flushSync();
    const origin = shipNode();
    harness.moveTo("Station_1");
    flushSync();
    expect(shipNode()).toBe(origin);
    await vi.waitFor(() => expect(shipNode()).toBe("738,778"), { timeout: 1000 });
    expect(shipNode()).not.toBe("846,549");
    await vi.waitFor(() => expect(shipNode()).toBe("846,549"), { timeout: 3000 });
    unmount(rendered);
    rendered = undefined;
  });
});

describe("gas giant labels", () => {
  it("uses one font size and follows the screen-pixel label threshold", () => {
    const { svg } = renderMap();
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ width: 800, height: 600 } as DOMRect);
    (rendered as unknown as { resetView: () => void }).resetView();
    flushSync();

    const labels = Array.from(document.querySelectorAll(".giants .body-name"));
    expect(labels).toHaveLength(4);
    expect(labels.every((label) => !label.hasAttribute("font-size"))).toBe(true);
    expect(labels.every((label) => !label.hasAttribute("stroke-width"))).toBe(true);
    expect(document.querySelector(".sol circle")?.getAttribute("fill")).toBe("#ffd43b");
    expect(document.querySelector(".sol .body-name")?.textContent).toBe("Sol");

    (rendered as unknown as { zoomOut: () => void }).zoomOut();
    flushSync();
    expect(labels.every((label) => !label.classList.contains("visible"))).toBe(true);

    const zoomIn = (rendered as unknown as { zoomIn: () => void }).zoomIn;
    for (let i = 0; i < 12; i++) {
      zoomIn();
      flushSync();
      if (labels.every((label) => label.classList.contains("visible"))) break;
    }
    expect(labels.every((label) => label.classList.contains("visible"))).toBe(true);
  });
});

describe("board destination selection", () => {
  it("keeps a stationary marker click intact instead of capturing it for panning", () => {
    const { svg, marker, onPickLanding } = renderMap();
    const capture = vi.fn();
    const release = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: release });

    pointer(marker, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(marker, "pointerup", 100);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onPickLanding).toHaveBeenCalledWith("Mars");
    expect(release).toHaveBeenCalledWith(1);
  });

  it("captures a marker gesture once it becomes a drag and suppresses selection", async () => {
    const { svg, marker, onPickLanding } = renderMap();
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(marker, "pointerdown", 100);
    pointer(svg, "pointermove", 120);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(svg, "pointerup", 120);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPickLanding).not.toHaveBeenCalled();

    await new Promise((resolve) => queueMicrotask(resolve));
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPickLanding).toHaveBeenCalledWith("Mars");
  });

  it("retains immediate capture for panning that starts on the background", () => {
    const { svg } = renderMap();
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });
    const sky = document.querySelector(".sky")!;
    pointer(sky, "pointerdown", 100);
    expect(capture).toHaveBeenCalledWith(1);
  });
});
