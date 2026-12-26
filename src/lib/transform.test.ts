import { test } from "node:test";
import assert from "node:assert/strict";
import { drawPhoto, initialEditState } from "./transform";

test("a canvas without filter applies brightness then contrast on every draw", () => {
  const source = { width: 2, height: 2 } as HTMLCanvasElement;
  const pixels = new Uint8ClampedArray(16);
  const ctx = {
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    fillRect() { pixels.fill(255); },
    clearRect() { pixels.fill(0); },
    drawImage() { pixels.set([128, 64, 32, 255, 128, 64, 32, 128]); },
    getImageData() { return { data: pixels.slice() }; },
    putImageData({ data }: ImageData) { pixels.set(data); },
  } as unknown as CanvasRenderingContext2D;

  drawPhoto(ctx, source, initialEditState, 2);
  drawPhoto(ctx, source, { ...initialEditState, brightness: 0.75, contrast: 1.25 }, 2);
  assert.deepEqual([...pixels.slice(0, 12)], [
    88, 28, 0, 255,       // opaque
    171, 141, 127, 255,   // half transparent over white
    255, 255, 255, 255,   // uncovered margin
  ]);
});
