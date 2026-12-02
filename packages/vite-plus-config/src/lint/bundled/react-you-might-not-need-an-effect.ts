import type { Plugin } from "vite-plus/lint/plugins";
import reactYouMightNotNeedAnEffect from "eslint-plugin-react-you-might-not-need-an-effect";

// eslint-disable-next-line typescript/no-unsafe-type-assertion -- ESLint's plugin type differs structurally from Oxlint's Plugin type; Oxlint loads standard ESLint v9 plugins directly at runtime.
const plugin: Plugin = reactYouMightNotNeedAnEffect as unknown as Plugin;

export default plugin;
