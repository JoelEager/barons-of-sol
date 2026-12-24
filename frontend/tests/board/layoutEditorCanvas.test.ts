// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import LayoutEditorCanvas from "../../../dev/layout-editor/LayoutEditorCanvas.svelte";
import {
  directionEdges,
  initialClusters,
  initialPositions,
} from "../../../dev/layout-editor/layoutEditorModel";
import { board } from "../../src/board/board";
import { groupColor, playerShipColor } from "../../src/board/boardLayout";
import { gasGiantMarkers } from "../../src/board/gasGiants";
import { locationIconFill } from "../../src/board/nodeMarkers";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

function boardNode(nodeId: string) {
  const node = board.nodes.find((entry) => entry.id === nodeId);
  if (!node) throw new Error(`missing board node ${nodeId}`);
  return node;
}

function nodeElement(nodeId: string): Element {
  const node = document.querySelector(`.node[data-node-id="${nodeId}"]`);
  expect(node, `${nodeId} node`).not.toBeNull();
  return node!;
}

function renderCanvas() {
  const selectedNode = boardNode("Mars");
  rendered = mount(LayoutEditorCanvas, {
    target: document.body,
    props: {
      viewBox: "0 0 100 100",
      setSvgElement: () => {},
      onWheel: () => {},
      onSvgPointerDown: () => {},
      onSvgPointerMove: () => {},
      onSvgPointerUp: () => {},
      onNodePointerDown: vi.fn(),
      positions: initialPositions,
      selectedNodeId: "Mars",
      showClusterGuides: true,
      clusters: initialClusters,
      showDirectionArrows: true,
      giants: gasGiantMarkers(initialClusters),
      showAllLabels: false,
      showOwnerPreview: true,
      showDepotPreview: true,
      showRocketPreview: false,
      selectedNode,
      selectedPos: initialPositions.Mars,
    },
  });
  flushSync();
}

describe("LayoutEditorCanvas board art", () => {
  it("renders the shared planet, deed, icon, label, and depot primitives", () => {
    renderCanvas();

    expect(document.querySelectorAll(".cluster-guide")).toHaveLength(
      Object.keys(initialClusters).length,
    );
    expect(document.querySelectorAll(".direction-arrow")).toHaveLength(directionEdges.length);
    expect(document.querySelectorAll(".giants .saturn-ring")).toHaveLength(2);
    expect(
      document.querySelectorAll('.giants circle[fill="url(#editor-planet-shade)"]'),
    ).toHaveLength(4);
    expect(document.querySelector(".giants .label")).toBeNull();

    const mars = nodeElement("Mars");
    expect(mars.querySelector(`circle[fill="${groupColor("Mars")}"]`)).not.toBeNull();
    expect(mars.querySelector('circle[fill="url(#editor-planet-shade)"]')).not.toBeNull();
    expect(mars.querySelector(`circle[stroke="${playerShipColor("ada")}"]`)).not.toBeNull();
    expect(mars.querySelector(".depot")).not.toBeNull();
    expect(mars.querySelector(".label.visible")?.textContent?.trim()).toBe("Mars");

    const dock = nodeElement("Dock_Solar");
    expect(dock.querySelector(`path[fill="${locationIconFill("dock")}"]`)).not.toBeNull();
  });
});
