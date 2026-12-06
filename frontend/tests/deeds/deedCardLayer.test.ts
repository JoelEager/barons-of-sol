// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DeedCardLayer from "../../src/deeds/DeedCardLayer.svelte";
import { configureSoundEffects } from "../../src/audio/soundEffects";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function capturePlayback(): string[] {
  const played: string[] = [];
  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    played.push(this.currentSrc || this.src);
    return Promise.resolve();
  });
  return played;
}

describe("deed card sound", () => {
  it("plays the deed-card sound when a deed card is displayed", () => {
    configureSoundEffects({ enabled: true, volume: 0.8 });
    const played = capturePlayback();
    rendered = mount(DeedCardLayer, {
      target: document.body,
      props: { nodeId: "Mars", deeds: {}, players: [], onClose: vi.fn() },
    });
    flushSync();
    expect(played.some((src) => src.includes("digital-blip-subtle."))).toBe(true);
  });

  it("does not play the deed-card sound while no card is displayed", () => {
    configureSoundEffects({ enabled: true, volume: 0.8 });
    const played = capturePlayback();
    rendered = mount(DeedCardLayer, {
      target: document.body,
      props: { nodeId: null, deeds: {}, players: [], onClose: vi.fn() },
    });
    flushSync();
    expect(played).toEqual([]);
  });
});
