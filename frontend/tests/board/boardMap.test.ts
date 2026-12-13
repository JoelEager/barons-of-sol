// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardMap from "../../src/board/BoardMap.svelte";
import BoardMapFitHarness from "./BoardMapFitHarness.svelte";
import BoardMapHarness from "./BoardMapHarness.svelte";
import BoardMapEliminationHarness from "./BoardMapEliminationHarness.svelte";
import BoardMapPlaybackHarness from "./BoardMapPlaybackHarness.svelte";
import type { PlayerRow } from "../../src/api";
import { board } from "../../src/board/board";
import { layoutById } from "../../src/board/boardLayout";
import { shipRingOffset } from "../../src/board/shipPlacement";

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

function renderMap(onOpenDeed = vi.fn()) {
  rendered = mount(BoardMap, {
    target: document.body,
    props: {
      players: [],
      deeds: {},
      landingChoices: ["Mars"],
      onOpenDeed,
    },
  });
  flushSync();
  const svg = document.querySelector("svg.board") as SVGSVGElement;
  return { svg, onOpenDeed };
}

function nodeByName(name: string): Element {
  const node = [...document.querySelectorAll(".node")].find(
    (group) => group.getAttribute("aria-label") === name,
  );
  expect(node, `${name} node`).toBeDefined();
  return node!;
}

function renderDeedMap(onOpenDeed = vi.fn()) {
  rendered = mount(BoardMap, {
    target: document.body,
    props: {
      players: [],
      deeds: {},
      onOpenDeed,
    },
  });
  flushSync();
  const svg = document.querySelector("svg.board") as SVGSVGElement;
  return { svg, onOpenDeed };
}

function shipNode(): string {
  const match = document.querySelector(".ships > g")?.getAttribute("transform") ?? "";
  return /translate\(([-\d.]+) ([-\d.]+)\)/.exec(match)?.slice(1).join(",") ?? match;
}

function expectedShipTranslate(nodeId: string): { x: number; y: number } {
  const pos = layoutById().get(nodeId)!;
  const node = board.nodes.find((n) => n.id === nodeId)!;
  const off = shipRingOffset(0, 1, Boolean(node.deed));
  return { x: pos.x + off.dx, y: pos.y + off.dy };
}

function shipTranslate(): { x: number; y: number } {
  const match = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
    document.querySelector(".ships > g")?.getAttribute("transform") ?? "",
  );
  return { x: Number(match?.[1]), y: Number(match?.[2]) };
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
    await vi.waitFor(
      () => {
        const { x, y } = shipTranslate();
        const expected = expectedShipTranslate("Well_Earth_1");
        expect(x).toBeCloseTo(expected.x, 1);
        expect(y).toBeCloseTo(expected.y, 1);
      },
      { timeout: 1000 },
    );
    await vi.waitFor(
      () => {
        const { x, y } = shipTranslate();
        const expected = expectedShipTranslate("Station_1");
        expect(x).toBeCloseTo(expected.x, 1);
        expect(y).toBeCloseTo(expected.y, 1);
      },
      { timeout: 3000 },
    );
    unmount(rendered);
    rendered = undefined;
  });

  it("snaps the ship to its destination while the tab is hidden", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const harness = mount(BoardMapHarness, { target: document.body });
    rendered = harness as ReturnType<typeof mount>;
    flushSync();
    harness.moveTo("Station_1");
    flushSync();
    const expected = expectedShipTranslate("Station_1");
    const { x, y } = shipTranslate();
    expect(x).toBeCloseTo(expected.x, 1);
    expect(y).toBeCloseTo(expected.y, 1);
    hidden.mockRestore();
  });
});

describe("movement playback", () => {
  it("holds post-movement deed changes and marks the moving ship as current", async () => {
    const harness = mount(BoardMapPlaybackHarness, { target: document.body });
    rendered = harness as ReturnType<typeof mount>;
    flushSync();

    const lightspeed = (playerId: string) =>
      document.querySelector(`.ships [data-player-id="${playerId}"] .lightspeed`) !== null;
    const ownerRingCount = () =>
      document.querySelectorAll('.node circle[stroke-width="3"]').length;

    expect(lightspeed("bea")).toBe(true);
    harness.moveTo(
      "Mercury",
      { Mercury: { owner_id: "ada", has_station: true } },
      [
        {
          kind: "moved",
          player_id: "ada",
          node_id: "Mercury",
          path: ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury"],
        },
        { kind: "bought", player_id: "ada", node_id: "Mercury" },
        { kind: "placed_station", player_id: "ada", node_id: "Mercury" },
      ],
    );
    flushSync();

    expect(lightspeed("ada")).toBe(true);
    expect(lightspeed("bea")).toBe(false);
    expect(document.querySelector(".depot")).toBeNull();
    expect(ownerRingCount()).toBe(0);

    await vi.waitFor(() => expect(document.querySelector(".depot")).not.toBeNull(), {
      timeout: 3000,
    });
    expect(ownerRingCount()).toBe(1);
    expect(lightspeed("ada")).toBe(false);
    expect(lightspeed("bea")).toBe(true);
    unmount(rendered);
    rendered = undefined;
  });

  it("animates consecutive AI moves with each turn's deed checkpoint", async () => {
    const harness = mount(BoardMapPlaybackHarness, { target: document.body });
    rendered = harness as ReturnType<typeof mount>;
    flushSync();

    const lightspeed = (playerId: string) =>
      document.querySelector(`.ships [data-player-id="${playerId}"] .lightspeed`) !== null;
    const node = (name: string) =>
      [...document.querySelectorAll(".node")].find(
        (group) => group.getAttribute("aria-label") === name,
      );
    const hasDepot = (name: string) => node(name)?.querySelector(".depot") != null;
    const hasOwnerRing = (name: string) =>
      node(name)?.querySelector('circle[stroke-width="3"]') != null;

    harness.movePlayers(
      { ada: "Mercury", cy: "Mars" },
      {
        Mercury: { owner_id: "ada", has_station: true },
        Mars: { owner_id: "cy", has_station: true },
      },
      [
        {
          kind: "moved",
          player_id: "ada",
          node_id: "Mercury",
          path: ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury"],
        },
        { kind: "bought", player_id: "ada", node_id: "Mercury" },
        { kind: "placed_station", player_id: "ada", node_id: "Mercury" },
        { kind: "turn_ended", player_id: "ada", other_id: "cy" },
        {
          kind: "moved",
          player_id: "cy",
          node_id: "Mars",
          path: ["Venus", "Well_Venus_1", "Mars"],
        },
        { kind: "bought", player_id: "cy", node_id: "Mars" },
        { kind: "placed_station", player_id: "cy", node_id: "Mars" },
        { kind: "turn_ended", player_id: "cy", other_id: "bea" },
      ],
    );
    flushSync();

    expect(lightspeed("ada")).toBe(true);
    expect(hasDepot("Mercury")).toBe(false);
    expect(hasDepot("Mars")).toBe(false);

    await vi.waitFor(() => expect(hasDepot("Mercury")).toBe(true), { timeout: 3000 });
    flushSync();
    expect(hasOwnerRing("Mercury")).toBe(true);
    expect(lightspeed("cy")).toBe(true);
    expect(hasDepot("Mars")).toBe(false);
    expect(hasOwnerRing("Mars")).toBe(false);

    await vi.waitFor(() => expect(hasDepot("Mars")).toBe(true), { timeout: 3000 });
    expect(hasOwnerRing("Mars")).toBe(true);
    expect(lightspeed("cy")).toBe(false);
    expect(lightspeed("bea")).toBe(true);
    unmount(rendered);
    rendered = undefined;
  });
});

describe("elimination breakup", () => {
  function shipAt(nodeId: string): boolean {
    const { x, y } = shipTranslate();
    const expected = expectedShipTranslate(nodeId);
    return Math.hypot(x - expected.x, y - expected.y) < 0.5;
  }

  it("flies the ship to the node it loses on before the wreck plays", async () => {
    const harness = mount(BoardMapEliminationHarness, { target: document.body });
    rendered = harness as ReturnType<typeof mount>;
    flushSync();

    harness.eliminate([
      {
        kind: "moved",
        player_id: "ada",
        node_id: "Mars",
        path: ["Earth", "Well_Earth_1", "Earth_Moon", "Mars"],
      },
      { kind: "eliminated", player_id: "ada", node_id: "Mars", detail: "bankrupt" },
    ]);
    flushSync();

    // The ship is still drawn mid-flight; the wreck has not started.
    expect(document.querySelector(".ship-breakup-wreck")).toBeNull();
    expect(shipAt("Earth")).toBe(true);
    expect(shipAt("Mars")).toBe(false);
    expect(document.querySelector(".ships .rocket-inner.hopping")).not.toBeNull();

    await vi.waitFor(
      () => expect(document.querySelector(".ship-breakup-wreck")).not.toBeNull(),
      { timeout: 3000 },
    );
    expect(document.querySelector('.ships [data-player-id="ada"]')).toBeNull();
    const match = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
      document.querySelector(".ship-breakup-wreck")?.getAttribute("transform") ?? "",
    );
    const expected = expectedShipTranslate("Mars");
    expect(Number(match?.[1])).toBeCloseTo(expected.x, 1);
    expect(Number(match?.[2])).toBeCloseTo(expected.y, 1);
    unmount(rendered);
    rendered = undefined;
  });
});

describe("opening turn replay", () => {
  function playerRow(id: string, node_id: string, is_ai = false): PlayerRow {
    return {
      id,
      name: id,
      node_id,
      credits: 1995,
      fuel: 20,
      unplaced_stations: 0,
      eliminated: false,
      is_ai,
    };
  }

  function shipGroup(playerId: string) {
    return document.querySelector(`.ships [data-player-id="${playerId}"]`);
  }

  function shipTranslateFor(playerId: string): { x: number; y: number } {
    const match = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
      shipGroup(playerId)?.getAttribute("transform") ?? "",
    );
    return { x: Number(match?.[1]), y: Number(match?.[2]) };
  }

  it("flies the opening AI moves in from the start node", async () => {
    rendered = mount(BoardMap, {
      target: document.body,
      props: {
        players: [playerRow("ada", "Mercury", true), playerRow("bea", "Earth")],
        deeds: {},
        currentPlayerId: "bea",
        events: [
          { kind: "game_started", player_id: "ada" },
          { kind: "ai_action", player_id: "ada", detail: "roll" },
          {
            kind: "moved",
            player_id: "ada",
            node_id: "Mercury",
            dice: [3, 4],
            path: ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury"],
          },
          { kind: "bought", player_id: "ada", node_id: "Mercury" },
          { kind: "turn_ended", player_id: "ada", other_id: "bea" },
          { kind: "ai_action", player_id: "bea", detail: "end_turn" },
        ],
      },
    });
    flushSync();

    const mercury = expectedShipTranslate("Mercury");
    const start = shipTranslateFor("ada");
    expect(Math.hypot(start.x - mercury.x, start.y - mercury.y)).toBeGreaterThan(1);
    expect(shipGroup("ada")?.querySelector(".lightspeed")).not.toBeNull();

    await vi.waitFor(
      () => {
        const { x, y } = shipTranslateFor("ada");
        expect(x).toBeCloseTo(mercury.x, 1);
        expect(y).toBeCloseTo(mercury.y, 1);
        expect(shipGroup("ada")?.querySelector(".lightspeed")).toBeNull();
      },
      { timeout: 3000 },
    );
    unmount(rendered);
    rendered = undefined;
  });

  it("snaps to final positions when the log already holds a human turn", () => {
    rendered = mount(BoardMap, {
      target: document.body,
      props: {
        players: [playerRow("ada", "Mercury", true), playerRow("bea", "Venus")],
        deeds: {},
        currentPlayerId: "ada",
        events: [
          { kind: "moved", player_id: "bea", node_id: "Venus", path: ["Earth", "Venus"] },
          { kind: "turn_ended", player_id: "bea", other_id: "ada" },
          {
            kind: "moved",
            player_id: "ada",
            node_id: "Mercury",
            path: ["Earth", "Mercury"],
          },
        ],
      },
    });
    flushSync();

    const mercury = expectedShipTranslate("Mercury");
    const { x, y } = shipTranslateFor("ada");
    expect(x).toBeCloseTo(mercury.x, 1);
    expect(y).toBeCloseTo(mercury.y, 1);
    expect(shipGroup("ada")?.querySelector(".rocket-inner.hopping")).toBeNull();
  });
});

describe("map refit", () => {
  function mountFitMap(mobileMap = false) {
    const harness = mount(BoardMapFitHarness, {
      target: document.body,
      props: { mobileMap },
    }) as unknown as {
      setCurrentPlayer: (id: string) => void;
      zoomIn: () => void;
      bumpFit: () => void;
    };
    rendered = harness as ReturnType<typeof mount>;
    flushSync();
    const svg = document.querySelector("svg.board") as SVGSVGElement;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      width: 800,
      height: 600,
    } as DOMRect);
    return { harness, svg };
  }

  it("keeps the desktop viewport when the current player changes", async () => {
    const { harness, svg } = mountFitMap();
    // Let the mount-time queued fit settle before zooming.
    await new Promise((resolve) => setTimeout(resolve, 0));
    harness.zoomIn();
    flushSync();
    const zoomed = svg.getAttribute("viewBox");

    harness.setCurrentPlayer("bea");
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(svg.getAttribute("viewBox")).toBe(zoomed);
  });

  it("keeps the mobile viewport when the current player changes", async () => {
    const { harness, svg } = mountFitMap(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    harness.zoomIn();
    flushSync();
    const zoomed = svg.getAttribute("viewBox");

    harness.setCurrentPlayer("bea");
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(svg.getAttribute("viewBox")).toBe(zoomed);
  });

  it("refits the mobile map when the visible area changes", async () => {
    const { harness, svg } = mountFitMap(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const fitted = svg.getAttribute("viewBox");

    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      width: 400,
      height: 600,
    } as DOMRect);
    harness.bumpFit();
    flushSync();
    await vi.waitFor(() => {
      expect(svg.getAttribute("viewBox")).not.toBe(fitted);
    });
  });
});

describe("orrery decorations", () => {
  it("does not draw dashed satellite orbit rings", () => {
    renderMap();
    expect(document.querySelectorAll(".moonring")).toHaveLength(0);
  });
});

describe("gas giant labels", () => {
  it("uses one font size and follows the screen-pixel label threshold", () => {
    const { svg } = renderMap();
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ width: 800, height: 600 } as DOMRect);
    (rendered as unknown as { resetView: () => void }).resetView();
    flushSync();

    const labels = Array.from(document.querySelectorAll(".giants .label"));
    expect(labels).toHaveLength(4);
    expect(labels.every((label) => !label.hasAttribute("font-size"))).toBe(true);
    expect(labels.every((label) => !label.hasAttribute("stroke-width"))).toBe(true);
    expect(document.querySelector('.sol circle[fill="url(#sungrad)"]')).not.toBeNull();
    expect(document.querySelector(".sol .label")?.textContent).toBe("Sol");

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

describe("deed inspection", () => {
  it("keeps a stationary planet click intact instead of capturing it for panning", () => {
    const { svg, onOpenDeed } = renderDeedMap();
    const marker = nodeByName("Mars").querySelector("circle.deed-pointer")!;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(marker, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(marker, "pointerup", 100);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith("Mars");
  });

  it("keeps a stationary facility-icon click intact instead of capturing it for panning", () => {
    const { svg, onOpenDeed } = renderDeedMap();
    const icon = nodeByName("Solar Space Dock").querySelector(".deed-inspect")!;
    const target = icon.querySelector("path") ?? icon;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(target, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(target, "pointerup", 100);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith("Dock_Solar");
  });

  it("opens the Earth card from the start node's disk", () => {
    const { svg, onOpenDeed } = renderDeedMap();
    const marker = nodeByName("Earth").querySelector("circle.deed-pointer")!;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(marker, "pointerdown", 100);
    pointer(marker, "pointerup", 100);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith("Earth");
  });

  it.each([
    ["Earth-Jupiter Lane 1", "Space_Earth_Jupiter_1"],
    ["Saturn Gravity Well 1", "Well_Saturn_1"],
    ["Uranus Space Bar", "SpaceBar_Uranus"],
  ])("opens the %s card from its node icon", (name, nodeId) => {
    const { svg, onOpenDeed } = renderDeedMap();
    const icon = nodeByName(name).querySelector(".deed-inspect")!;
    const target = icon.querySelector("path") ?? icon;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(target, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(target, "pointerup", 100);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith(nodeId);
  });

  it("opens the lane card from the hit area covering the icon's empty center", () => {
    const { svg, onOpenDeed } = renderDeedMap();
    const hit = nodeByName("Earth-Jupiter Lane 1").querySelector(".node-hit")!;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(hit, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(hit, "pointerup", 100);
    hit.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith("Space_Earth_Jupiter_1");
  });

  it("captures a deed-marker gesture once it becomes a drag and suppresses inspection", async () => {
    const { svg, onOpenDeed } = renderDeedMap();
    const marker = nodeByName("Mars").querySelector("circle.deed-pointer")!;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(marker, "pointerdown", 100);
    pointer(svg, "pointermove", 120);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(svg, "pointerup", 120);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onOpenDeed).not.toHaveBeenCalled();

    await new Promise((resolve) => queueMicrotask(resolve));
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onOpenDeed).toHaveBeenCalledWith("Mars");
  });

  it.each(["Jupiter", "Saturn", "Uranus", "Neptune"])(
    "opens the %s card from the gas giant disc",
    (name) => {
      const { svg, onOpenDeed } = renderDeedMap();
      const giant = document.querySelector(`.giant[data-giant-id="${name}"]`)!;
      const disc = giant.querySelector("circle")!;
      const capture = vi.fn();
      Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

      pointer(disc, "pointerdown", 100);
      expect(capture).not.toHaveBeenCalled();
      pointer(disc, "pointerup", 100);
      disc.dispatchEvent(new MouseEvent("click", { bubbles: true }));

      expect(onOpenDeed).toHaveBeenCalledWith(name);
    },
  );
});

describe("board destination inspection", () => {
  it("dims non-destination nodes while a landing choice is pending", () => {
    renderMap();
    expect(nodeByName("Mars").classList.contains("dimmed")).toBe(false);
    expect(nodeByName("Mars").classList.contains("landable")).toBe(true);
    expect(nodeByName("Venus").classList.contains("dimmed")).toBe(true);
    expect(nodeByName("Solar Space Dock").classList.contains("dimmed")).toBe(true);
  });

  it("opens a destination's deed card on click instead of landing there", () => {
    const { svg, onOpenDeed } = renderMap();
    const marker = nodeByName("Mars").querySelector("circle.deed-pointer")!;
    const capture = vi.fn();
    const release = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: release });

    pointer(marker, "pointerdown", 100);
    expect(capture).not.toHaveBeenCalled();
    pointer(marker, "pointerup", 100);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onOpenDeed).toHaveBeenCalledWith("Mars");
    expect(release).toHaveBeenCalledWith(1);
  });

  it("captures a marker gesture once it becomes a drag and suppresses inspection", async () => {
    const { svg, onOpenDeed } = renderMap();
    const marker = nodeByName("Mars").querySelector("circle.deed-pointer")!;
    const capture = vi.fn();
    Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: vi.fn() });

    pointer(marker, "pointerdown", 100);
    pointer(svg, "pointermove", 120);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(svg, "pointerup", 120);
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onOpenDeed).not.toHaveBeenCalled();

    await new Promise((resolve) => queueMicrotask(resolve));
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onOpenDeed).toHaveBeenCalledWith("Mars");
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
