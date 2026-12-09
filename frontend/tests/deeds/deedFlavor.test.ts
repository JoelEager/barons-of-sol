import { describe, expect, it } from "vitest";
import { board } from "../../src/board/board";
import { DEED_FLAVOR } from "../../src/deeds/deedFlavor";

describe("deed flavor coverage", () => {
  it("has one fact for every deed on the board", () => {
    const deedIds = board.nodes.filter((node) => node.deed).map((node) => node.id).sort();
    const missing = deedIds.filter((id) => !DEED_FLAVOR[id]?.text?.trim());
    expect(missing).toEqual([]);
  });
});