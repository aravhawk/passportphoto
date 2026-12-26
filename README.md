# Passport Photo Studio

Make a 2×2 inch US passport photo in your browser: **https://passportphoto.aravjain.dev**

Upload a JPG, PNG or WebP, or capture from your webcam. Position the face against head and eye guides, adjust zoom, rotation, flip, brightness and contrast, and optionally replace the background with white. Export a JPG or PNG at 600×600 px (300 DPI) or 1200×1200 px (600 DPI), with the print density written into the file.

Photos are processed on your device and are not uploaded. The first use of the white-background option downloads a segmentation model from `staticimgly.com`.

## Limitations

- The guides help you position the photo. The app does not detect faces or check compliance, so review the result against the [official photo requirements](https://travel.state.gov/content/travel/en/passports/how-apply/photos.html).
- Many browsers cannot open iPhone HEIC files. Convert them to JPG first.

## Stack

Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, the Canvas API and [@imgly/background-removal](https://github.com/imgly/background-removal-js). There is no backend.

## Development

Requires Node 26 and pnpm 11.

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm build
pnpm start        # serve the production build
```

Checks:

```bash
pnpm test
pnpm lint
pnpm build
pnpm typecheck
pnpm exec playwright install chromium   # once
pnpm test:browser                       # needs a production build
```

The production origin is `SITE_URL` in `src/lib/site.ts`. The social card and icons are generated in code; see [src/app/_og/README.md](src/app/_og/README.md).

## License

[MIT](LICENSE) © 2026 Arav Jain. This covers the code in this repository, not its dependencies: `@imgly/background-removal` is [AGPL-3.0](https://github.com/imgly/background-removal-js/blob/main/LICENSE.md). The bundled fonts are under the [SIL Open Font License](src/app/_og/fonts/licenses).

Report security issues as described in [SECURITY.md](SECURITY.md).
