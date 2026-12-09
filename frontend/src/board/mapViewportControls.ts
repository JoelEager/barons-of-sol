import {
  exceededDragThreshold,
  panViewport,
  zoomViewportAt,
  type Viewport,
} from "./boardViewport";

interface MapViewportControlsOptions {
  getViewport: () => Viewport;
  setViewport: (viewport: Viewport) => void;
  rect: () => DOMRect;
  interactiveTarget: (target: EventTarget | null) => boolean;
  syncMapWidth: () => void;
}

export function createMapViewportControls({
  getViewport,
  setViewport,
  rect,
  interactiveTarget,
  syncMapWidth,
}: MapViewportControlsOptions) {
  let suppressClick = false;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragViewport: Viewport | null = null;
  let deferCaptureToDrag = false;
  let pinchStartDistance = 0;
  let pinchStartViewport: Viewport | null = null;

  function localPointer(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const box = rect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    const { x, y } = localPointer(event);
    const box = rect();
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    setViewport(zoomViewportAt(getViewport(), factor, x, y, box.width, box.height));
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    dragging = true;
    suppressClick = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragViewport = { ...getViewport() };
    // Capturing on pointerdown retargets the browser's click to the SVG,
    // bypassing interactive markers. Preserve their clicks until they become drags.
    deferCaptureToDrag = interactiveTarget(event.target);
    if (!deferCaptureToDrag) {
      (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging || !dragViewport) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (exceededDragThreshold(dx, dy)) {
      suppressClick = true;
      if (deferCaptureToDrag) {
        deferCaptureToDrag = false;
        (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
      }
    }
    const box = rect();
    setViewport(panViewport(dragViewport, dx, dy, box.width, box.height));
  }

  function onPointerUp(event: PointerEvent) {
    dragging = false;
    deferCaptureToDrag = false;
    dragViewport = null;
    (event.currentTarget as Element).releasePointerCapture?.(event.pointerId);
    if (suppressClick) {
      queueMicrotask(() => {
        suppressClick = false;
      });
    }
  }

  function touchDistance(touches: TouchList): number {
    if (touches.length < 2) return 0;
    const a = touches[0];
    const b = touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function onTouchStart(event: TouchEvent) {
    if (event.touches.length === 2) {
      pinchStartDistance = touchDistance(event.touches);
      pinchStartViewport = { ...getViewport() };
    }
  }

  function onTouchMove(event: TouchEvent) {
    if (event.touches.length !== 2 || !pinchStartViewport || pinchStartDistance <= 0) return;
    event.preventDefault();
    const distance = touchDistance(event.touches);
    const factor = distance / pinchStartDistance;
    const cx = (event.touches[0].clientX + event.touches[1].clientX) / 2;
    const cy = (event.touches[0].clientY + event.touches[1].clientY) / 2;
    const box = rect();
    setViewport(zoomViewportAt(
      pinchStartViewport,
      factor,
      cx - box.left,
      cy - box.top,
      box.width,
      box.height,
    ));
    suppressClick = true;
  }

  function onTouchEnd() {
    pinchStartDistance = 0;
    pinchStartViewport = null;
    queueMicrotask(() => {
      suppressClick = false;
    });
  }

  function zoomBy(factor: number) {
    const box = rect();
    setViewport(zoomViewportAt(getViewport(), factor, box.width / 2, box.height / 2, box.width, box.height));
    syncMapWidth();
  }

  return {
    onWheel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    zoomBy,
    shouldSuppressClick: () => suppressClick,
  };
}
