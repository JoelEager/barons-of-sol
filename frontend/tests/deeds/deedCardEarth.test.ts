// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import DeedCard from "../../src/deeds/DeedCard.svelte";
import { board } from "../../src/board/board";
import { FUEL_UNIT_NAME_SINGULAR } from "../../src/config";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

describe("Earth deed card", () => {
  it("shows landing income and fuel price as hero stats", () => {
    rendered = mount(DeedCard, {
      target: document.body,
      props: { nodeId: "Earth", deeds: {}, players: [] },
    });
    flushSync();
    const text = document.body.textContent ?? "";
    expect(text).toContain("Landing income");
    expect(text).toContain(String(board.rules.landEarthCredits));
    expect(text).toContain(FUEL_UNIT_NAME_SINGULAR);
    expect(text).toContain(String(board.rules.earthFuelPrice));
    expect(text).toContain("Not for sale");
    expect(text).not.toContain("Tier rates");
    expect(document.querySelector(".syndicate-note")).toBeNull();
  });

  it("names the passing income in the deed note", () => {
    rendered = mount(DeedCard, {
      target: document.body,
      props: { nodeId: "Earth", deeds: {}, players: [] },
    });
    flushSync();
    const note = document.querySelector(".station-deed-note")!;
    expect(note.textContent).toContain("Passing Earth");
    expect(note.textContent).toContain(String(board.rules.passEarthCredits));
  });
});

describe("space lane, gravity well, and space bar cards", () => {
  it.each([
    ["Space_Earth_Jupiter_1", "Earth-Jupiter Lane 1", "Open space"],
    ["Well_Saturn_1", "Saturn Gravity Well 1", "continues orbiting"],
    ["Well_Earth_1", "Earth Gravity Well", "preceding planet"],
    ["SpaceBar_Uranus", "Uranus Space Bar", "instead of rolling"],
    ["SpaceBar_Neptune", "Neptune Space Bar", "instead of rolling"],
  ])(
    "shows only a how-it-works note for %s",
    (nodeId, title, noteText) => {
      rendered = mount(DeedCard, {
        target: document.body,
        props: { nodeId, deeds: {}, players: [] },
      });
      flushSync();
      const text = document.body.textContent ?? "";
      expect(document.querySelector("h2")?.textContent).toBe(title);
      expect(text).toContain("Not for sale");
      expect(
        document.querySelector(".station-deed-note")?.textContent,
      ).toContain(noteText);
      expect(document.querySelector(".hero")).toBeNull();
      expect(document.querySelector("table")).toBeNull();
      expect(document.querySelector(".syndicate-note")).toBeNull();
    },
  );
});
