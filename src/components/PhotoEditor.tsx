"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { drawPhoto, SCALE_MIN, SCALE_MAX, type EditState } from "@/lib/transform";
import GuideOverlay from "./GuideOverlay";

interface Props {
  image: HTMLImageElement;
  state: EditState;
  onChange: React.Dispatch<React.SetStateAction<EditState>>;
  showGuides: boolean;
}

const clampScale = (s: number) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, s));

// Returns state after multiplying scale by `factor`, keeping the content under
// `anchor` fixed. `anchor` is the zoom point as a fraction offset from the
// frame center (e.g. cursor or pinch midpoint). Offset is a screen-space
// translate in drawPhoto, so this holds regardless of rotation/flip.
function zoomAbout(state: EditState, factor: number, anchorX: number, anchorY: number): EditState {
  const newScale = clampScale(state.scale * factor);
  const f = newScale / state.scale;
  return {
    ...state,
    scale: newScale,
    offsetX: f * state.offsetX + (1 - f) * anchorX,
    offsetY: f * state.offsetY + (1 - f) * anchorY,
  };
}

export default function PhotoEditor({ image, state, onChange, showGuides }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());

  // Keep one observer for the lifetime of the editor, using the latest crop.
  const render = useEffectEvent((reason: "edit" | "resize") => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const px = Math.max(1, Math.round(container.clientWidth * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    } else if (reason === "resize") {
      // ResizeObserver also fires on first observation, after the initial draw.
      return;
    }
    const ctx = canvas.getContext("2d");
    if (ctx) drawPhoto(ctx, image, state, px);
  });

  useEffect(() => {
    render("edit");
  }, [image, state]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => render("resize"));
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Wheel-to-zoom (desktop), anchored at the cursor.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      const size = rect.width || 1;
      const ax = (e.clientX - (rect.left + size / 2)) / size;
      const ay = (e.clientY - (rect.top + size / 2)) / size;
      const factor = Math.exp(-e.deltaY * 0.0015);
      onChange((prev) => zoomAbout(prev, factor, ax, ay));
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, [onChange]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (pointers.current.size >= 2) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pts = pointers.current;
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const size = rect.width || 1;
    const cur = { x: e.clientX, y: e.clientY };
    pts.set(e.pointerId, cur);

    // Zoom around the previous midpoint, then translate to the new one.
    // The pointer map already has both starting positions on the first move.
    if (pts.size === 2) {
      const [a, b] = pts.values();
      const anchor = a === cur ? b : a;
      const before = Math.hypot(prev.x - anchor.x, prev.y - anchor.y);
      const after = Math.hypot(cur.x - anchor.x, cur.y - anchor.y);
      const factor = before && after ? after / before : 1;
      const ax = ((anchor.x + prev.x) / 2 - rect.left) / size - 0.5;
      const ay = ((anchor.y + prev.y) / 2 - rect.top) / size - 0.5;
      onChange((s) => {
        const zoomed = zoomAbout(s, factor, ax, ay);
        return {
          ...zoomed,
          offsetX: zoomed.offsetX + (cur.x - prev.x) / (2 * size),
          offsetY: zoomed.offsetY + (cur.y - prev.y) / (2 * size),
        };
      });
    } else {
      pan((cur.x - prev.x) / size, (cur.y - prev.y) / size);
    }
  };

  const pan = (dx: number, dy: number) => {
    onChange((s) => ({ ...s, offsetX: s.offsetX + dx, offsetY: s.offsetY + dy }));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    switch (e.key) {
      case "ArrowLeft": pan(-step, 0); break;
      case "ArrowRight": pan(step, 0); break;
      case "ArrowUp": pan(0, -step); break;
      case "ArrowDown": pan(0, step); break;
      default: return;
    }
    e.preventDefault();
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label="Photo crop. Use arrow keys to reposition the photo."
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="relative aspect-square w-full cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)] ring-1 ring-white/15 active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onLostPointerCapture={endPointer}
    >
      <canvas ref={canvasRef} className="h-full w-full" />
      <GuideOverlay show={showGuides} />
    </div>
  );
}
