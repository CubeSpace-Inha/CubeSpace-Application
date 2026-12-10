import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";

// @cubespace/protocol은 TS 원본을 내보내므로 main · preload에 같이 묶는다
const bundleProtocol = { build: { externalizeDeps: { exclude: ["@cubespace/protocol"] } } };

export default defineConfig({
  main: bundleProtocol,
  preload: {
    build: {
      ...bundleProtocol.build,
      rollupOptions: { input: { index: "src/preload/index.ts", status: "src/preload/status.ts" } },
    },
  },
  renderer: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "src/renderer/index.html"),
          status: resolve(__dirname, "src/renderer/device-status.html"),
        },
      },
    },
    publicDir: "public",
    plugins: [react()],
  },
});
