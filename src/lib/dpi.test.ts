// Run: pnpm test  (node --test with native TS type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { stampDpi } from "./dpi";

function chunk(type: string, data: number[]): number[] {
  const len = data.length;
  // CRC isn't validated by these tests; zeros are fine for fixture chunks.
  return [len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255,
    ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
}
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk("IHDR", new Array(13).fill(0));
const IDAT = chunk("IDAT", [1, 2, 3]);
const IEND = chunk("IEND", []);

function countChunks(bytes: Uint8Array, type: string): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8, n = 0;
  while (p + 8 <= bytes.length) {
    const t = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (t === type) n++;
    p += 12 + dv.getUint32(p);
  }
  return n;
}
function physDpm(bytes: Uint8Array): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8;
  while (p + 8 <= bytes.length) {
    const t = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (t === "pHYs") return dv.getUint32(p + 8);
    p += 12 + dv.getUint32(p);
  }
  return -1;
}

test("PNG without pHYs gets one inserted after IHDR", () => {
  const png = new Uint8Array([...SIG, ...IHDR, ...IDAT, ...IEND]);
  const out = stampDpi(png, "image/png");
  assert.equal(countChunks(out, "pHYs"), 1);
  assert.equal(physDpm(out), 11811);
  assert.equal(String.fromCharCode(...out.subarray(37, 41)), "pHYs");
});

test("PNG with existing pHYs is overwritten, not duplicated", () => {
  const existing = chunk("pHYs", [0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1]); // 72 dpi
  const png = new Uint8Array([...SIG, ...IHDR, ...existing, ...IDAT, ...IEND]);
  const out = stampDpi(png, "image/png");
  assert.equal(out.length, png.length);
  assert.equal(countChunks(out, "pHYs"), 1);
  assert.equal(physDpm(out), 11811);
});

test("non-PNG bytes pass through", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(stampDpi(bytes, "image/png"), bytes);
  assert.equal(stampDpi(bytes, "image/webp"), bytes);
});

test("JPEG JFIF density is set to 300 dpi", () => {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const jpg = new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
  const out = stampDpi(jpg, "image/jpeg");
  assert.equal(out[2 + 11], 1);
  assert.equal((out[2 + 12] << 8) | out[2 + 13], 300);
  assert.equal((out[2 + 14] << 8) | out[2 + 15], 300);
});

test("explicit dpi is honored (1200 px export -> 600 dpi so it prints at 2 in)", () => {
  const png = new Uint8Array([...SIG, ...IHDR, ...IDAT, ...IEND]);
  assert.equal(physDpm(stampDpi(png, "image/png", 600)), 23622);
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const jpg = new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
  const out = stampDpi(jpg, "image/jpeg", 600);
  assert.equal((out[2 + 12] << 8) | out[2 + 13], 600);
});

test("a short JFIF segment cannot overwrite the following marker", () => {
  const jpg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0, 7, ...Buffer.from("JFIF\0"),
    0xff, 0xfe, 0, 6, 1, 2, 3, 4, 0xff, 0xd9,
  ]);
  assert.equal(stampDpi(jpg, "image/jpeg"), jpg);
});

for (const app0 of [[], [0xff, 0xe0, 0, 9, ...Buffer.from("JFIF-X\0")]]) {
  test(`JPEG ${app0.length ? "with unrelated APP0" : "without APP0"} gets a new JFIF header`, () => {
    const frame = [0xff, 0xc0, 0, 17, 8, 4, 176, 4, 176, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
    const scan = [0xff, 0xda, 0, 12, 3, 1, 0, 2, 17, 3, 17, 0, 63, 0, 0xff, 0xd9];
    const jpg = new Uint8Array([0xff, 0xd8, ...app0, ...frame, ...scan]);
    const out = stampDpi(jpg, "image/jpeg", 600);
    assert.deepEqual([...out.subarray(0, 20)], [
      0xff, 0xd8, 0xff, 0xe0, 0, 16, ...Buffer.from("JFIF\0"), 1, 2, 1, 2, 88, 2, 88, 0, 0,
    ]);
    assert.deepEqual(out.subarray(20), jpg.subarray(2));
  });
}
