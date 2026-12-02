import { createRequire } from "node:module";
import { URL, fileURLToPath, pathToFileURL } from "node:url";

const fromSource = import.meta.url.endsWith(".ts");
const require = createRequire(import.meta.url);

// Oxlint loads a JS plugin from its file. Run from source, that is the TypeScript entry (or the
// installed devDependency for third-party plugins); from the published package, it is the built
// entry shipped inside `dist/` so consumers need zero extra runtime dependencies or ESLint peers.
export const kasoaPluginFile: string = fileURLToPath(
  fromSource
    ? new URL("plugin/index.ts", import.meta.url)
    : import.meta.resolve("@kasoa/vite-plus-config/oxlint-plugin"),
);

const bundledDir = new URL("../bundled/", pathToFileURL(kasoaPluginFile));

export const reactYouMightNotNeedAnEffectPluginFile: string = fromSource
  ? require.resolve("eslint-plugin-react-you-might-not-need-an-effect")
  : fileURLToPath(new URL("react-you-might-not-need-an-effect.mjs", bundledDir));

export const playwrightPluginFile: string = fromSource
  ? require.resolve("eslint-plugin-playwright")
  : fileURLToPath(new URL("playwright.mjs", bundledDir));
