<script lang="ts">
  interface Props {
    text: string;
    y: number;
    visible: boolean;
    x?: number;
    body?: boolean;
  }

  let { text, y, visible, x, body = false }: Props = $props();
</script>

<text
  class="label"
  class:visible
  class:body-label={body}
  {x}
  {y}
  text-anchor="middle"
  dominant-baseline={body ? "central" : undefined}
  pointer-events={body ? undefined : "none"}
>{text}</text>

<style>
  .label {
    font-size: 7.5px;
    fill: #f4f7ff;
    opacity: 0;
    user-select: none;
    paint-order: stroke;
    stroke: #060a14;
    stroke-width: 2.5px;
    transition: opacity 0.15s ease;
  }
  .label.visible {
    opacity: 1;
    filter: drop-shadow(0 0 2px rgba(60, 242, 255, 0.55));
  }
  .label.body-label {
    stroke: #3a4763;
  }
  .label.body-label.visible {
    filter: none;
  }
</style>
