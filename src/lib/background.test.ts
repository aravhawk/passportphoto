import { test } from "node:test";
import assert from "node:assert/strict";
import { compositeOnWhite } from "./background";

test("background compositing releases the bitmap when no canvas context is available", () => {
  let closed = 0;
  const bitmap = { width: 32, height: 32, close: () => { closed++; } } as ImageBitmap;
  const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
  assert.throws(() => compositeOnWhite(canvas, bitmap), /2D canvas context/);
  assert.equal(closed, 1);
});
