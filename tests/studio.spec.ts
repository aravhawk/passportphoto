import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').waitFor({ state: "attached" });
});

async function upload(page: Page, color = "red", type = "image/png") {
  await page.locator('input[type="file"]').evaluate(async (input: HTMLInputElement, { color, type }) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 64, 64);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)));
    const files = new DataTransfer();
    files.items.add(new File([blob], "photo.png", { type }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { color, type });
}

function pixel(page: Page, x = 0.5) {
  return page.locator("canvas").first().evaluate((canvas: HTMLCanvasElement, x) =>
    Array.from(canvas.getContext("2d")!.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data), x);
}

test("the upload target opens a file chooser from the keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "Camera" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toContainText("Drop a photo");
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  expect((await chooser).isMultiple()).toBe(false);
});

test("accepts a supported photo without a MIME type", async ({ page }) => {
  await upload(page, "blue", "");
  await expect(page.locator("canvas").first()).toBeVisible();
});

test("rejects unsupported images even if labelled PNG", async ({ page }) => {
  await page.locator('input[type="file"]').setInputFiles({
    name: "photo.png", mimeType: "image/png",
    buffer: Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"),
  });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("JPG");
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("announces corrupt data, releases its URL and allows retry", async ({ page }) => {
  await page.evaluate(() => {
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => {
      revoke(url);
      document.body.dataset.revoked = url;
    };
  });
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({
    name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from([255, 216, 255, 224]),
  });
  await expect(page.locator("body")).toHaveAttribute("data-revoked", /^blob:/);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("decode");
  await expect(input).toHaveValue("");
  await upload(page);
  await expect(page.locator("canvas").first()).toBeVisible();
});

test("a slow first decode cannot replace the newer photo", async ({ page }) => {
  await page.evaluate(() => {
    const Original = window.Image;
    window.Image = class extends Original {
      constructor() {
        super();
        window.Image = Original;
        this.addEventListener("load", (event) => {
          event.stopImmediatePropagation();
          window.addEventListener("resume", () => this.dispatchEvent(new Event("load")), { once: true });
          document.body.dataset.pending = "yes";
        }, { once: true });
      }
    };
  });
  await upload(page);
  await expect(page.locator("body")).toHaveAttribute("data-pending", "yes");
  await upload(page, "blue");
  await expect.poll(() => pixel(page)).toEqual([0, 0, 255, 255]);
  await page.evaluate(() => window.dispatchEvent(new Event("resume")));
  await frames(page);
  expect(await pixel(page)).toEqual([0, 0, 255, 255]);
});

async function frames(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test("a previous photo's model failure does not change the new editor", async ({ page }) => {
  await page.evaluate(() => {
    const fetch = window.fetch;
    window.fetch = (url, options) => {
      if (!String(url).endsWith("resources.json")) return fetch(url, options);
      document.body.dataset.pending = "yes";
      return new Promise((_, reject) =>
        window.addEventListener("resume", () => reject(new Error("offline")), { once: true }));
    };
  });
  await upload(page);
  await page.getByText("Whiten background").click();
  await expect(page.locator("body")).toHaveAttribute("data-pending", "yes");
  await page.getByText("Choose a different photo").click();
  await upload(page, "blue");
  await expect(page.getByText(/First use downloads/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("resume")));
  await frames(page);
  await expect(page.getByText(/First use downloads/)).toBeVisible();
});

test("the editor keeps a square backing canvas even at its default width", async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 800 });
  await upload(page);
  const canvas = page.locator("canvas").first();
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual([300, 300]);
});

test("one pan draws the editor once and a resize keeps the new crop", async ({ page }) => {
  await upload(page);
  const canvas = page.locator("canvas").first();
  await expect.poll(() => pixel(page, 0)).toEqual([255, 0, 0, 255]);
  await frames(page);
  await canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext("2d")!;
    let draws = 0;
    ctx.drawImage = new Proxy(ctx.drawImage, {
      apply(draw, context, args) {
        el.dataset.draws = String(++draws);
        return Reflect.apply(draw, context, args);
      },
    });
  });
  await page.getByRole("group", { name: /Photo crop/ }).press("ArrowRight");
  await frames(page);
  await expect(canvas).toHaveAttribute("data-draws", "1");

  await page.setViewportSize({ width: 440, height: 800 });
  await expect(canvas).toHaveJSProperty("width", 400);
  expect(await pixel(page, 0)).toEqual([255, 255, 255, 255]);
  expect(await pixel(page)).toEqual([255, 0, 0, 255]);
});

test("arrow keys move the crop, sliders retain visible focus and toggles expose state", async ({ page }) => {
  await upload(page);
  const editor = page.locator("canvas").first().locator("..");
  await editor.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => pixel(page, 0)).toEqual([255, 255, 255, 255]);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => pixel(page, 0)).toEqual([255, 0, 0, 255]);
  const zoom = page.getByRole("slider").first();
  await zoom.focus();
  await expect(zoom).not.toHaveCSS("outline-style", "none");
  await expect(page.getByText("Guides", { exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("wheel deltas in the same frame accumulate", async ({ page }) => {
  await upload(page);
  await page.locator("canvas").first().evaluate((canvas) => {
    for (let i = 0; i < 2; i++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    }
  });
  await expect(page.getByRole("slider").first()).toHaveValue("1.35");
});

test("a pinch preserves the stationary finger from the first move", async ({ page }) => {
  await upload(page);
  await page.locator("canvas").first().evaluate((canvas) => {
    const box = canvas.parentElement!;
    box.setPointerCapture = () => {};
    const rect = box.getBoundingClientRect();
    function touch(type: string, pointerId: number, x: number) {
      box.dispatchEvent(new PointerEvent(type, {
        pointerId, bubbles: true, pointerType: "touch",
        clientX: rect.left + x * rect.width, clientY: rect.top + rect.width / 2,
      }));
    }
    touch("pointerdown", 1, 0.25);
    touch("pointerdown", 2, 0.5);
    touch("pointermove", 2, 0.75);
  });
  await expect(page.getByRole("slider").first()).toHaveValue("2");
});

test("reports encoding failure and re-enables download", async ({ page }) => {
  await upload(page);
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = (callback) => callback(null); });
  const button = page.getByText("Download JPG");
  await button.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/export/i);
  await expect(button).toBeEnabled();
});

test("the resolution label matches the selected file density", async ({ page }) => {
  await upload(page);
  await expect(page.getByText("Resolution · 300 DPI")).toBeVisible();
  await page.getByText("1200×1200").click();
  await expect(page.getByText("Resolution · 600 DPI")).toBeVisible();
});

test("a failed preview stops the acquired camera immediately", async ({ page }) => {
  await page.evaluate(() => {
    const stream = document.createElement("canvas").captureStream();
    navigator.mediaDevices.getUserMedia = async () => stream;
    HTMLMediaElement.prototype.play = async () => { throw new Error("play failed"); };
    window.addEventListener("check", () => {
      document.body.dataset.track = stream.getTracks()[0].readyState;
    });
  });
  await page.getByRole("button", { name: "Camera" }).click();
  await expect(page.getByText(/Camera unavailable/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("check")));
  await expect(page.locator("body")).toHaveAttribute("data-track", "ended");
});

test("a late camera error cannot tear down a working replacement", async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => {
      navigator.mediaDevices.getUserMedia = async () => document.createElement("canvas").captureStream();
      return new Promise((_, reject) => {
        window.addEventListener("resume", () => reject(new Error("cancelled")), { once: true });
      });
    };
    HTMLMediaElement.prototype.play = async () => {};
  });
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByTitle("Switch camera").click();
  await expect(page.getByText("Capture photo")).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("resume")));
  await frames(page);
  await expect(page.getByText("Capture photo")).toBeEnabled();
});

async function mockCamera(page: Page) {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream();
      requestAnimationFrame(() => canvas.getContext("2d")!.fillRect(0, 0, 100, 100));
      return stream;
    };
  });
}

test("leaving the camera discards an unfinished capture", async ({ page }) => {
  await mockCamera(page);
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      encode.call(this, (blob) => {
        window.addEventListener("resume", () => callback(blob), { once: true });
        document.body.dataset.pending = "yes";
      });
    };
  });
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByText("Capture photo").click();
  await expect(page.locator("body")).toHaveAttribute("data-pending", "yes");
  await page.getByRole("button", { name: "Upload" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("resume")));
  await frames(page);
  await expect(page.getByText(/Drop a photo/)).toBeVisible();
});

for (const format of ["JPG", "PNG"]) {
  for (const size of [600, 1200]) {
    test(`${format} ${size} keeps the EXIF-oriented center crop and prints at two inches`, async ({ page }) => {
      // Rotate a wide image 90° clockwise. Downscaling and square cropping should
      // discard the green ends and leave red above blue.
      const jpeg = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 2400;
        canvas.height = 800;
        const ctx = canvas.getContext("2d")!;
        for (const [i, color] of ["green", "green", "red", "blue", "green", "green"].entries()) {
          ctx.fillStyle = color;
          ctx.fillRect(i * 400, 0, 400, 800);
        }
        return canvas.toDataURL("image/jpeg").split(",")[1];
      });
      const bytes = Buffer.from(jpeg, "base64");
      const orientation6 = Buffer.from("ffe100224578696600004d4d002a00000008000101120003000000010006000000000000", "hex");
      await page.locator('input[type="file"]').setInputFiles({
        name: "rotated.jpg", mimeType: "image/jpeg",
        buffer: Buffer.concat([bytes.subarray(0, 2), orientation6, bytes.subarray(2)]),
      });
      await page.getByText(format, { exact: true }).click();
      await page.getByText(`${size}×${size}`).click();
      const download = page.waitForEvent("download");
      await page.getByText(`Download ${format}`).click();
      const file = await readFile(await (await download).path());
      if (format === "PNG") {
        const p = file.indexOf("pHYs");
        expect(p).toBeGreaterThan(0);
        expect(file[p + 12]).toBe(1);
        for (const axis of [4, 8]) expect(file.readUInt32BE(p + axis)).toBe(Math.round(size / 2 / 0.0254));
      } else {
        const p = file.indexOf("JFIF");
        expect(p).toBeGreaterThan(0);
        expect(file[p + 7]).toBe(1);
        for (const axis of [8, 10]) expect(file.readUInt16BE(p + axis)).toBe(size / 2);
      }
      const result = await page.evaluate(async ({ data, mime }) => {
        const image = new Image();
        image.src = `data:${mime};base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 10;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0, 10, 10);
        return [image.width, image.height, ctx.getImageData(5, 1, 1, 1).data[0], ctx.getImageData(5, 8, 1, 1).data[2]];
      }, { data: file.toString("base64"), mime: format === "JPG" ? "image/jpeg" : "image/png" });
      expect(result.slice(0, 2)).toEqual([size, size]);
      expect(result[2]).toBeGreaterThan(240);
      expect(result[3]).toBeGreaterThan(240);
    });
  }
}

async function thinPng(page: Page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4096;
    canvas.height = 1;
    return canvas.toDataURL().split(",")[1];
  });
  return { name: "thin.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
}

test("failed downscaling does not send an oversized photo to the editor", async ({ page }) => {
  const file = await thinPng(page);
  await page.evaluate(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: () => null });
  });
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Downscaling failed");
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("a thin PNG does not round its short side down to zero", async ({ page }) => {
  await page.locator('input[type="file"]').setInputFiles(await thinPng(page));
  await expect(page.locator("canvas").first()).toBeVisible();
});

test("camera encoding failure is announced and can be retried", async ({ page }) => {
  await mockCamera(page);
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = (callback) => callback(null);
  });
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByText("Capture photo").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/capture/i);
  await expect(page.getByText("Capture photo")).toBeEnabled();
});
