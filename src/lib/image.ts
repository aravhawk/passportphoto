// Helpers for turning files / blobs into decoded <img> elements, with a cap on
// dimensions so the editor stays responsive on very large photos.

export const MAX_SOURCE_SIDE = 2000;

export function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode this image. Try a JPG, PNG, or WebP file."));
    };
    img.src = url;
  });
}

// Decodes a blob and, if it exceeds MAX_SOURCE_SIDE, returns a downscaled copy.
// Returns both the image (for the editor) and a blob (for background removal).
export async function prepareSource(
  blob: Blob,
): Promise<{ image: HTMLImageElement; blob: Blob }> {
  // File.type can be empty or based solely on the filename. Check the
  // container before decoding, then give the segmenter the detected MIME.
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  let type: string;
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    type = "image/jpeg";
  } else if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => header[i] === b)) {
    type = "image/png";
  } else if (
    String.fromCharCode(...header.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...header.subarray(8)) === "WEBP"
  ) {
    type = "image/webp";
  } else {
    throw new Error("Choose a JPG, PNG, or WebP photo.");
  }
  if (blob.type !== type) blob = blob.slice(0, blob.size, type);
  const image = await blobToImage(blob);
  const longest = Math.max(image.width, image.height);
  if (longest <= MAX_SOURCE_SIDE) return { image, blob };

  const ratio = MAX_SOURCE_SIDE / longest;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Downscaling failed.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

  const scaledBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Downscaling failed."))),
      "image/png",
    );
  });
  return { image: await blobToImage(scaledBlob), blob: scaledBlob };
}
