// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import DeedCard from "../../src/deeds/DeedCard.svelte";
import { board } from "../../src/board/board";
import { FUEL_DEPOT_NAME } from "../../src/config";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

describe("Trader Station deed card", () => {
  it("shows landing income instead of rent tables", () => {
    rendered = mount(DeedCard, {
      target: document.body,
      props: { nodeId: "Station_1", deeds: { Station_1: { owner_id: null, has_station: false } }, players: [] },
    });
    flushSync();
    const text = document.body.textContent ?? "";
    expect(text).toContain("Landing income");
    expect(text).toContain("450");
    expect(text).toContain(FUEL_DEPOT_NAME);
    expect(text).toContain(String(board.rules.stationPrice));
    expect(text).not.toContain("Rent tiers");
    expect(text).not.toContain("Fuel tiers");
  });

  it("shows the depot price in the compact layout", () => {
    rendered = mount(DeedCard, {
      target: document.body,
      props: {
        nodeId: "Station_2",
        deeds: { Station_2: { owner_id: null, has_station: false } },
        players: [],
        compact: true,
      },
    });
    flushSync();
    const grid = document.querySelector(".compact-grid")!;
    expect(grid.textContent).toContain(FUEL_DEPOT_NAME);
    expect(grid.textContent).toContain(String(board.rules.stationPrice));
  });
});