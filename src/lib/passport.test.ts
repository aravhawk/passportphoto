import { test } from "node:test";
import assert from "node:assert/strict";
import { dpiForSize, OUTPUT_SIZES, PHOTO_INCHES, GUIDES } from "./passport";

test("every output size prints at exactly 2x2 in", () => {
  for (const size of OUTPUT_SIZES) assert.equal(size / dpiForSize(size), PHOTO_INCHES);
  assert.equal(dpiForSize(600), 300);
  assert.equal(dpiForSize(1200), 600);
});

test("guide geometry stays within the State Dept ranges", () => {
  // Eyes 1 1/8"–1 3/8" from the bottom of a 2" photo.
  assert.equal(GUIDES.eyeBandTop, 1 - 1.375 / 2);
  assert.equal(GUIDES.eyeBandBottom, 1 - 1.125 / 2);
  const head = GUIDES.headChin - GUIDES.headCrown; // must be 1"–1 3/8" -> 0.5–0.6875
  assert.ok(head >= 0.5 && head <= 0.6875);
  assert.ok(GUIDES.eyeLine >= GUIDES.eyeBandTop && GUIDES.eyeLine <= GUIDES.eyeBandBottom);
});
