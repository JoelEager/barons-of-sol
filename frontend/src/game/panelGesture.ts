/** Stop wheel and touch gestures from reaching the map underneath overlays. */
export function shieldMapGestures(node: HTMLElement): { destroy: () => void } {
  const stopWheel = (event: WheelEvent) => {
    event.stopPropagation();
  };
  const stopPointer = (event: PointerEvent) => {
    event.stopPropagation();
  };
  node.addEventListener("wheel", stopWheel, { passive: false });
  node.addEventListener("pointerdown", stopPointer);
  return {
    destroy() {
      node.removeEventListener("wheel", stopWheel);
      node.removeEventListener("pointerdown", stopPointer);
    },
  };
}