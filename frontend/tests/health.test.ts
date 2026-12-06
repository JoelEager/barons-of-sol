import { describe, expect, it } from "vitest";

describe("scaffold", () => {
  it("has a buildable app entry", async () => {
    const mod = await import("../src/App.svelte");
    expect(mod.default).toBeTruthy();
  });
});
