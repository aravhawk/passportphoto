import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3178";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL },
  webServer: {
    command: "pnpm start -H 127.0.0.1 -p 3178",
    url: baseURL,
  },
});
