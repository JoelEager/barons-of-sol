// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardMap from "../src/game/BoardMap.svelte";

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
