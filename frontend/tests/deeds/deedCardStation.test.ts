// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import DeedCard from "../../src/deeds/DeedCard.svelte";
import { CURRENCY_NAME } from "../../src/config";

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
    expect(text).toContain(`450 ${CURRENCY_NAME}`);
    expect(text).not.toContain("Rent tiers");
    expect(text).not.toContain("Fuel tiers");
  });
});