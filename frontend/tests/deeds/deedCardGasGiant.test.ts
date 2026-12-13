// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import DeedCard from "../../src/deeds/DeedCard.svelte";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

describe("gas giant cards", () => {
  it.each([
    ["Jupiter", ["Io", "Ganymede"]],
    ["Saturn", ["Mimas", "Titan"]],
    ["Uranus", ["Miranda", "Titania"]],
    ["Neptune", ["Nereid", "Triton"]],
  ])("shows the orbit warning and satellite deeds for %s", (nodeId, moons) => {
    rendered = mount(DeedCard, {
      target: document.body,
      props: { nodeId, deeds: {}, players: [] },
    });
    flushSync();

    const text = document.body.textContent ?? "";
    expect(document.querySelector("h2")?.textContent).toBe(nodeId);
    expect(text).toContain("Not for sale");
    expect(document.querySelector(".station-deed-note")?.textContent).toBe(
      "Players cannot visit this planet, but its immense gravitational pull can trap their rockets in orbit as they visit its satellites.",
    );
    const memberNames = [...document.querySelectorAll(".members .member-name")].map(
      (item) => item.textContent,
    );
    for (const moon of moons) {
      expect(memberNames).toContain(moon);
    }
    expect(document.querySelector(".members li.here")).toBeNull();
    expect(document.querySelector(".hero")).toBeNull();
    expect(document.querySelector("table")).toBeNull();
    expect(document.querySelector(".syndicate-note")).toBeNull();
  });
});
