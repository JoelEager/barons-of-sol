<script lang="ts">
  import type { BoardNode } from "../../frontend/src/board/board";
  import { LAYOUT_MIN_NODE_DISTANCE } from "../../frontend/src/board/boardLayout";
  import { NODE_NAMES } from "../../frontend/src/board/nodeNames";
  import { round1, type Point } from "./layoutEditorModel";

  interface Crossing {
    a: { from: string; to: string };
    b: { from: string; to: string };
  }

  interface Props {
    saving: boolean;
    dirty: boolean;
    saveState: string;
    saveError: string;
    saveLayout: () => void;
    resetLayout: () => void;
    downloadLayout: () => void;
    nodeFilter: string;
    filteredNodes: BoardNode[];
    selectedNodeId: string;
    selectedNode: BoardNode | null;
    selectedPos: Point | undefined;
    setSelectedCoordinate: (axis: "x" | "y", raw: string) => void;
    nudgeSelected: (dx: number, dy: number) => void;
    showRocketPreview: boolean;
    showOwnerPreview: boolean;
    showDepotPreview: boolean;
    showAllLabels: boolean;
    showClusterGuides: boolean;
    showDirectionArrows: boolean;
    resetView: () => void;
    snapStep: number;
    snapPlanetsToOrbits: boolean;
    snapAllPlanetsToOrbits: () => void;
    crossings: Crossing[];
    tooClose: { a: string; b: string; distance: number }[];
    routeClearance: { edge: { from: string; to: string }; nodeId: string; distance: number } | null;
    edgeLengthStats: { min: number; mean: number; max: number } | null;
    mapBounds: { width: number; height: number; aspect: number } | null;
  }

  let {
    saving,
    dirty,
    saveState,
    saveError,
    saveLayout,
    resetLayout,
    downloadLayout,
    nodeFilter = $bindable(""),
    filteredNodes,
    selectedNodeId = $bindable(""),
    selectedNode,
    selectedPos,
    setSelectedCoordinate,
    nudgeSelected,
    showRocketPreview = $bindable(true),
    showOwnerPreview = $bindable(true),
    showDepotPreview = $bindable(true),
    showAllLabels = $bindable(true),
    showClusterGuides = $bindable(true),
    showDirectionArrows = $bindable(true),
    resetView,
    snapStep = $bindable(1),
    snapPlanetsToOrbits = $bindable(true),
    snapAllPlanetsToOrbits,
    crossings,
    tooClose,
    routeClearance,
    edgeLengthStats,
    mapBounds,
  }: Props = $props();
</script>

<aside class="editor-panel">
  <header>
    <h1>Layout editor</h1>
    <p>Drag any node to reposition it. Drag empty space to pan; use the mouse wheel to zoom.</p>
  </header>

  <section class="controls actions" aria-label="Layout actions">
    <button class="bos-btn bos-btn-primary" type="button" onclick={saveLayout} disabled={saving || !dirty}>
      {saving ? "Saving…" : "Save layout"}
    </button>
    <button class="bos-btn" type="button" onclick={resetLayout} disabled={!dirty}>Reset</button>
    <button class="bos-btn" type="button" onclick={downloadLayout}>Download JSON</button>
    {#if saveState}<p class="status ok">{saveState}</p>{/if}
    {#if saveError}<p class="status error">{saveError}</p>{/if}
  </section>

  <section class="controls" aria-label="Node selection">
    <h2>Node</h2>
    <input
      class="text-input"
      type="search"
      placeholder="Filter nodes…"
      bind:value={nodeFilter}
      aria-label="Filter nodes"
    />
    <select class="node-list" bind:value={selectedNodeId} size="9" aria-label="Map nodes">
      {#each filteredNodes as node (node.id)}
        <option value={node.id}>{NODE_NAMES[node.id] ?? node.id}</option>
      {/each}
    </select>
    {#if selectedNode && selectedPos}
      <div class="selected-summary">
        <strong>{NODE_NAMES[selectedNode.id] ?? selectedNode.id}</strong>
        <span>{selectedNode.id}</span>
      </div>
      <div class="coord-grid">
        <label>
          X
          <input
            type="number"
            step="0.1"
            value={round1(selectedPos.x)}
            oninput={(event) => setSelectedCoordinate("x", event.currentTarget.value)}
          />
        </label>
        <label>
          Y
          <input
            type="number"
            step="0.1"
            value={round1(selectedPos.y)}
            oninput={(event) => setSelectedCoordinate("y", event.currentTarget.value)}
          />
        </label>
      </div>
      <div class="nudge-pad" aria-label="Nudge selected node">
        <span></span>
        <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge up" onclick={() => nudgeSelected(0, -snapStep || -1)}>↑</button>
        <span></span>
        <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge left" onclick={() => nudgeSelected(-snapStep || -1, 0)}>←</button>
        <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge down" onclick={() => nudgeSelected(0, snapStep || 1)}>↓</button>
        <button type="button" class="bos-btn bos-btn-icon" aria-label="Nudge right" onclick={() => nudgeSelected(snapStep || 1, 0)}>→</button>
      </div>
    {/if}
  </section>

  <section class="controls" aria-label="Decoration previews">
    <h2>Preview on selected node</h2>
    <label class="check-row">
      <input type="checkbox" bind:checked={showRocketPreview} />
      Rockets
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={showOwnerPreview} />
      Ownership ring
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={showDepotPreview} />
      Fuel depot
    </label>
  </section>

  <section class="controls" aria-label="View options">
    <h2>View</h2>
    <label class="check-row">
      <input type="checkbox" bind:checked={showAllLabels} />
      Show all labels
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={showClusterGuides} />
      Show moon-ring guides
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={showDirectionArrows} />
      Show direction arrows
    </label>
    <button class="bos-btn" type="button" onclick={resetView}>Fit map</button>
  </section>

  <section class="controls" aria-label="Snapping">
    <h2>Snapping</h2>
    <label class="select-row">
      Grid snap
      <select bind:value={snapStep}>
        <option value={0}>Off</option>
        <option value={0.1}>0.1</option>
        <option value={0.5}>0.5</option>
        <option value={1}>1</option>
        <option value={5}>5</option>
        <option value={10}>10</option>
      </select>
    </label>
    <label class="check-row">
      <input
        type="checkbox"
        bind:checked={snapPlanetsToOrbits}
        onchange={() => {
          if (snapPlanetsToOrbits) snapAllPlanetsToOrbits();
        }}
      />
      Snap planets to orbits
    </label>
  </section>

  <section class="controls validation" aria-label="Layout validation">
    <h2>Validation</h2>
    <dl>
      <div><dt>Route crossings</dt><dd class:bad={crossings.length > 0}>{crossings.length}</dd></div>
      <div><dt>Close pairs</dt><dd class:bad={tooClose.length > 0}>{tooClose.length}</dd></div>
      <div><dt>Minimum gap</dt><dd>{LAYOUT_MIN_NODE_DISTANCE}</dd></div>
      {#if routeClearance}
        <div><dt>Route clearance</dt><dd>{routeClearance.distance.toFixed(1)}</dd></div>
      {/if}
      {#if edgeLengthStats}
        <div>
          <dt>Edge min/mean/max</dt>
          <dd>{edgeLengthStats.min.toFixed(1)} / {edgeLengthStats.mean.toFixed(1)} / {edgeLengthStats.max.toFixed(1)}</dd>
        </div>
      {/if}
      {#if mapBounds}
        <div><dt>Map bounds</dt><dd>{Math.round(mapBounds.width)} × {Math.round(mapBounds.height)}</dd></div>
        <div><dt>Map aspect</dt><dd>{mapBounds.aspect.toFixed(2)}</dd></div>
      {/if}
    </dl>
    {#if crossings.length > 0}
      <p class="warning">Crossing: {crossings[0].a.from}–{crossings[0].a.to} / {crossings[0].b.from}–{crossings[0].b.to}</p>
    {/if}
    {#if tooClose.length > 0}
      <p class="warning">Closest pair: {tooClose[0].a} / {tooClose[0].b} ({tooClose[0].distance.toFixed(1)})</p>
    {/if}
    {#if routeClearance}
      <p class="metric-note">
        Closest route pass: {routeClearance.edge.from}–{routeClearance.edge.to} near {routeClearance.nodeId}
      </p>
    {/if}
  </section>
</aside>

<style>
  .editor-panel {
    overflow-y: auto;
    padding: 1rem;
    border-right: 1px solid var(--bos-border);
    background: rgba(8, 14, 28, 0.96);
    box-shadow: 8px 0 28px rgba(0, 0, 0, 0.32);
    z-index: 2;
  }
  h1 {
    margin: 0 0 0.35rem;
    font-family: var(--bos-font-display);
    font-size: 1.2rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  h2 {
    margin: 0 0 0.6rem;
    font-family: var(--bos-font-display);
    font-size: 0.82rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #cfe0ff;
  }
  p {
    color: var(--bos-text-muted);
    line-height: 1.35;
  }
  .controls {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid rgba(60, 242, 255, 0.18);
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .actions .bos-btn-primary,
  .actions .status {
    grid-column: 1 / -1;
  }
  .bos-btn,
  .text-input,
  select,
  input[type="number"] {
    font: inherit;
  }
  .bos-btn {
    min-height: 2.25rem;
  }
  .text-input,
  select,
  input[type="number"] {
    box-sizing: border-box;
    width: 100%;
    color: var(--bos-text);
    background: rgba(12, 20, 36, 0.92);
    border: 1px solid var(--bos-border);
    border-radius: var(--bos-radius-sm);
    padding: 0.45rem 0.55rem;
  }
  .node-list {
    margin-top: 0.5rem;
    min-height: 11rem;
  }
  .selected-summary {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    margin-top: 0.65rem;
  }
  .selected-summary span {
    color: var(--bos-text-dim);
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }
  .coord-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    margin-top: 0.65rem;
  }
  .coord-grid label,
  .select-row {
    display: grid;
    gap: 0.3rem;
    color: var(--bos-text-muted);
    font-size: 0.82rem;
  }
  .nudge-pad {
    width: max-content;
    display: grid;
    grid-template-columns: repeat(3, 2.25rem);
    gap: 0.3rem;
    margin: 0.65rem auto 0;
  }
  .nudge-pad .bos-btn-icon {
    width: 2.25rem;
    height: 2.25rem;
    min-height: 2.25rem;
  }
  .check-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.55rem 0;
    color: var(--bos-text);
  }
  .select-row {
    margin: 0.55rem 0;
  }
  .status {
    margin: 0.4rem 0 0;
    font-size: 0.82rem;
  }
  .status.ok {
    color: #51cf66;
  }
  .status.error,
  .warning {
    color: #ff8787;
  }
  .validation dl {
    display: grid;
    gap: 0.35rem;
    margin: 0;
  }
  .validation dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  .validation dt {
    color: var(--bos-text-muted);
  }
  .validation dd {
    margin: 0;
    color: #51cf66;
    font-weight: 700;
  }
  .validation dd.bad {
    color: #ff8787;
  }
  .warning,
  .metric-note {
    margin: 0.6rem 0 0;
    font-size: 0.78rem;
  }
  .metric-note {
    color: var(--bos-text-muted);
  }
  @media (max-width: 800px) {
    .editor-panel {
      padding: 0.7rem;
    }
  }
</style>
