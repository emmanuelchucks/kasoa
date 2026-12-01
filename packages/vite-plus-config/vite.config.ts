import {
  baseToolingConfig,
  composeConfig,
  libraryPackConfig,
  nodeRuntimeConfig,
  nodeTestLintConfig,
} from "./src/index.ts";

export default composeConfig(
  baseToolingConfig,
  nodeRuntimeConfig,
  nodeTestLintConfig,
  libraryPackConfig,
  {
    pack: {
      deps: {
        neverBundle: [
          "vite-plus",
          "@cloudflare/vitest-plugin",
          "wrangler",
          "@babel/core",
          "vitest-native",
        ],
      },
      entry: {
        "src/index": "./src/index.ts",
        "src/cloudflare-workers/index": "./src/cloudflare-workers/index.ts",
        "src/guards/index": "./src/guards/index.ts",
        "src/lint/plugin/index": "./src/lint/plugin/index.ts",
        "src/react-native/index": "./src/react-native/index.ts",
      },
    },
  },
);
