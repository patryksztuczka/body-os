import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: "react-native-web" },
      {
        find: /^@react-native\/assets-registry\/registry$/,
        replacement: "react-native-web/dist/modules/AssetRegistry",
      },
    ],
    mainFields: ["module", "main"],
    extensions: [".web.tsx", ".web.ts", ".web.js", ".tsx", ".ts", ".mjs", ".js", ".jsx", ".json"],
  },
  define: {
    __DEV__: "true",
    "process.env.APP_MANIFEST": JSON.stringify(
      JSON.stringify({ scheme: "body-os-test", extra: { apiUrl: "http://api.test" } }),
    ),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: { include: [/global\.css/] },
    server: { deps: { inline: [/react-native/, /@react-navigation/, /expo/] } },
    retry: 0,
    allowOnly: !process.env["CI"],
    passWithNoTests: false,
    fsModuleCachePath: "node_modules/.vitest-cache",
  },
});
