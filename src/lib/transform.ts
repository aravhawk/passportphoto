// Shared drawing logic so the on-screen editor preview and the exported file are
// pixel-identical. All positional state is resolution-independent (offsets are
// fractions of the frame, scale is relative to a "cover" fit), so the same state
// renders correctly at any output size.

export interface EditState {
  scale: number; // 1 = image covers the square frame
  offsetX: number; // pan, as a fraction of frame width (+right)
  offsetY: number; // pan, as a fraction of frame height (+down)
  rotation: number; // radians
  flipX: boolean;
  brightness: number; // 1 = unchanged
  contrast: number; // 1 = unchanged
}

export const initialEditState: EditState = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  flipX: false,
  brightness: 1,
  contrast: 1,
};

export const SCALE_MIN = 0.5;
export const SCALE_MAX = 4;

export interface Drawable {
  width: number;
  height: number;
}

// Scale needed for the source image's shorter side to fill the square frame.
export function coverScale(img: Drawable, size: number): number {
  return size / Math.min(img.width, img.height);
}

// Some WebKit canvases lack filter. Adjust the cropped pixels before compositing
// over white so transparent areas and margins stay white even when darkening.
function adjustPixels(
  ctx: CanvasRenderingContext2D,
  size: number,
  { brightness, contrast }: EditState,
) {
  const lookup = new Uint8ClampedArray(256);
  for (let i = 0; i < lookup.length; i++) {
    const bright = Math.min(255, i * brightness);
    lookup[i] = (bright - 127.5) * contrast + 127.5;
  }

  const frame = ctx.getImageData(0, 0, size, size);
  const { data } = frame;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lookup[data[i]];
    data[i + 1] = lookup[data[i + 1]];
    data[i + 2] = lookup[data[i + 2]];

    const alpha = data[i + 3];
    if (alpha === 255) continue;
    for (let j = i; j < i + 3; j++) {
      data[j] = data[j] * (alpha / 255) + (255 - alpha);
    }
    data[i + 3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
}

// Renders the image into a `size` x `size` context over a white background.
export function drawPhoto(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & Drawable,
  state: EditState,
  size: number,
) {
  const hasFilter = typeof ctx.filter === "string";
  const adjustManually = !hasFilter && (state.brightness !== 1 || state.contrast !== 1);
  ctx.save();
  if (adjustManually) {
    ctx.clearRect(0, 0, size, size);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
  }

  const s = coverScale(img, size) * state.scale;
  ctx.translate(size / 2 + state.offsetX * size, size / 2 + state.offsetY * size);
  ctx.rotate(state.rotation);
  ctx.scale(state.flipX ? -s : s, s);
  if (hasFilter) {
    ctx.filter = `brightness(${state.brightness}) contrast(${state.contrast})`;
  }
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();

  if (adjustManually) adjustPixels(ctx, size, state);
}
