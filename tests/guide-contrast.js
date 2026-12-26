// With a photo open and guides enabled, run in the browser console or via
// agent-browser --session <session> eval --stdin < tests/guide-contrast.js
(async () => {
  const svg = document.querySelector("canvas + svg").cloneNode(true);
  svg.setAttribute("width", "335");
  svg.setAttribute("height", "335");
  const image = new Image();
  image.src = "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();

  const ctx = new OffscreenCanvas(335, 335).getContext("2d");
  const missing = [];
  for (const background of ["white", "black"]) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 335, 335);
    ctx.drawImage(image, 0, 0);
    // Sample the crown away from the center line, and the line above the crown.
    for (const [guide, x, y, w, h] of [
      ["head oval", 134, 39, 25, 14],
      ["center line", 165, 5, 5, 28],
    ]) {
      const { data } = ctx.getImageData(x, y, w, h);
      // Each channel at or below 148 on white or above 89 on black guarantees 3:1 contrast.
      const contrasts = background === "white" ? (v) => v <= 148 : (v) => v > 89;
      const visible = data.some((v, i) =>
        i % 4 === 0 && contrasts(v) && contrasts(data[i + 1]) && contrasts(data[i + 2]),
      );
      if (!visible) missing.push(`${guide} on ${background}`);
    }
  }
  if (missing.length) throw new Error(`Missing contrast for ${missing.join(", ")}`);
  return "Both guides visible on white and black";
})();
