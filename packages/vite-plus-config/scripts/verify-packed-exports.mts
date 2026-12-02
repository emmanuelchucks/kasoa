import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, resolve as resolvePath } from "node:path";
import process from "node:process";

const packageRoot = resolvePath(import.meta.dirname, "..");
const packageNodeModules = resolvePath(packageRoot, "node_modules");

function run(command: string, args: readonly string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit" });

    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} exited with status ${String(code)}`));
    });
  });
}

async function linkDependency(fixturePath: string, name: string): Promise<void> {
  const linkPath = resolvePath(fixturePath, "node_modules", name);

  await mkdir(dirname(linkPath), { recursive: true });
  await symlink(resolvePath(packageNodeModules, name), linkPath);
}

async function typeCheck(fixturePath: string): Promise<void> {
  await run(
    process.execPath,
    [resolvePath(fixturePath, "node_modules/typescript/bin/tsc"), "--project", "tsconfig.json"],
    fixturePath,
  );
}

const temporaryRoot = resolvePath(homedir(), "tmp");

await mkdir(temporaryRoot, { recursive: true });
const fixturePath = await mkdtemp(resolvePath(temporaryRoot, "kasoa-packed-exports-"));

try {
  await run("pnpm", ["pack", "--pack-destination", fixturePath], packageRoot);
  const files = await readdir(fixturePath);
  const tarballName = files.find((file) => file.endsWith(".tgz"));

  if (tarballName === undefined) {
    throw new Error("pnpm pack did not create a tarball");
  }

  await run("tar", ["-xzf", resolvePath(fixturePath, tarballName)], fixturePath);
  await Promise.all([
    linkDependency(fixturePath, "typescript"),
    linkDependency(fixturePath, "vite-plus"),
  ]);
  await mkdir(resolvePath(fixturePath, "node_modules/@kasoa"), { recursive: true });
  await symlink(
    resolvePath(fixturePath, "package"),
    resolvePath(fixturePath, "node_modules/@kasoa/vite-plus-config"),
  );
  await writeFile(
    resolvePath(fixturePath, "root-consumer.mjs"),
    `import {
  CODE_FILES,
  COMMONJS_FILES,
  CONFIG_FILES,
  RUNTIME_OVERRIDE_EXCLUDE_FILES,
  TEST_FILES,
  VITEST_SETUP_FILES,
  baseToolingConfig,
  browserLint,
  browserRuntimeConfig,
  browserTestLint,
  browserTestLintConfig,
  cloudflareWorkerGeneratedConfig,
  cloudflareWorkerLint,
  cloudflareWorkerRuntimeConfig,
  cloudflareWorkerTestLint,
  cloudflareWorkerTestLintConfig,
  composeConfig,
  libraryPackConfig,
  libraryPackDefaults,
  nodeLint,
  nodeRuntimeConfig,
  nodeTestLint,
  nodeTestLintConfig,
  playwrightTestLint,
  playwrightTestLintConfig,
  reactCoreConfig,
  reactCoreLint,
  reactDomConfig,
  reactDomLint,
  reactNativeGeneratedConfig,
  reactNativeLint,
  reactNativeRuntimeConfig,
  reactNativeRuntimeLint,
  reactNativeTestLint,
  reactNativeTestLintConfig,
  reactWebLint,
  workspaceRunConfig,
} from "@kasoa/vite-plus-config";

const fragments = [baseToolingConfig, browserRuntimeConfig, browserTestLintConfig, cloudflareWorkerGeneratedConfig, cloudflareWorkerRuntimeConfig, cloudflareWorkerTestLintConfig, libraryPackConfig, nodeRuntimeConfig, nodeTestLintConfig, playwrightTestLintConfig, reactCoreConfig, reactDomConfig, reactNativeGeneratedConfig, reactNativeRuntimeConfig, reactNativeTestLintConfig, workspaceRunConfig];
const profiles = [browserLint, browserTestLint, cloudflareWorkerLint, cloudflareWorkerTestLint, nodeLint, nodeTestLint, playwrightTestLint, reactCoreLint, reactDomLint, reactNativeLint, reactNativeRuntimeLint, reactNativeTestLint, reactWebLint];
const patterns = [CODE_FILES, COMMONJS_FILES, CONFIG_FILES, RUNTIME_OVERRIDE_EXCLUDE_FILES, TEST_FILES, VITEST_SETUP_FILES];
const config = composeConfig(baseToolingConfig, nodeRuntimeConfig, nodeTestLintConfig);
if (config.lint?.env?.node !== true) throw new Error("Node fragment did not compose");
if (fragments.some((fragment) => typeof fragment !== "object")) throw new Error("Invalid config fragment");
if (profiles.some((profile) => typeof profile !== "object")) throw new Error("Invalid lint profile");
if (patterns.some((pattern) => pattern.length === 0)) throw new Error("Empty file pattern");
if (libraryPackDefaults.format?.[0] !== "esm") throw new Error("Invalid pack defaults");
`,
  );
  await writeFile(
    resolvePath(fixturePath, "root.config.mts"),
    `import type { ConfigFragment } from "@kasoa/vite-plus-config";
import type { Plugin } from "vite-plus";
import {
  baseToolingConfig,
  composeConfig,
  libraryPackConfig,
  nodeRuntimeConfig,
  nodeTestLint,
  nodeTestLintConfig,
  reactNativeTestLint,
  VITEST_SETUP_FILES,
} from "@kasoa/vite-plus-config";

const plugin = { name: "consumer-plugin" } satisfies Plugin;
const asynchronousPlugin = Promise.resolve(plugin);
const asynchronousPluginGroup = Promise.resolve([plugin]);
const recursivelyNestedPlugins = [[plugin, [Promise.resolve([plugin, [null]])]]];
const override = {
  plugins: [plugin, asynchronousPlugin, asynchronousPluginGroup, recursivelyNestedPlugins, false],
  resolve: { alias: { "#": new URL("./src", import.meta.url).pathname } },
} satisfies ConfigFragment;
const nativeTestCustomization = {
  lint: {
    overrides: [
      { files: [...VITEST_SETUP_FILES], ...nodeTestLint },
      { files: ["apps/mobile/**/*.test.{ts,tsx}"], ...reactNativeTestLint },
    ],
  },
} satisfies ConfigFragment;
export default composeConfig(baseToolingConfig, nodeRuntimeConfig, nodeTestLintConfig, libraryPackConfig, nativeTestCustomization, override);
`,
  );
  await writeFile(
    resolvePath(fixturePath, "tsconfig.json"),
    '{"compilerOptions":{"module":"NodeNext","moduleResolution":"NodeNext","noEmit":true,"skipLibCheck":true,"strict":true,"target":"ES2024"},"include":["*.mts"]}\n',
  );
  await run(process.execPath, [resolvePath(fixturePath, "root-consumer.mjs")], fixturePath);
  await typeCheck(fixturePath);

  // Verify ./oxlint-plugin (including keyName) and ./guards without @babel/core installed.
  await writeFile(
    resolvePath(fixturePath, "guards-consumer.mjs"),
    `import kasoaPlugin, { keyName } from "@kasoa/vite-plus-config/oxlint-plugin";
import {
  appliesToScope,
  checkDisables,
  checkDocReferences,
  checkReactCompiler,
  checkRepoDocs,
  checkRuleProbes,
  collectReactCompilerSkips,
  createReactCompilerLogger,
  escapeGlob,
  findDisablesInSource,
  markdownAnchors,
  mergeOverridesPerFile,
  mergeRestrictedImports,
  mergeRestrictedNames,
  normalizeOxlintRuleCode,
  parseOxlintJsonDiagnostics,
  slugifyHeading,
} from "@kasoa/vite-plus-config/guards";

if (kasoaPlugin.meta?.name !== "kasoa") throw new Error("Invalid oxlint plugin default export");
if (typeof keyName !== "function") throw new Error("keyName not exported");
if (keyName({ type: "Identifier", name: "catch" }, false) !== "catch") {
  throw new Error("keyName returned unexpected value");
}
if (!appliesToScope({ files: ["src/**"] }, "src/index.ts")) throw new Error("appliesToScope failed");
if (escapeGlob("app/(tabs)/[id].tsx") !== "app/[(]tabs[)]/[[]id[]].tsx") throw new Error("escapeGlob failed");
if (slugifyHeading("Hello World") !== "hello-world") throw new Error("slugifyHeading failed");
if (!markdownAnchors("# Hello").has("hello")) throw new Error("markdownAnchors failed");
if (!checkDocReferences(new Map([["README.md", "# Hi\\n"]])).ok) throw new Error("checkDocReferences failed");
if (findDisablesInSource("a.ts", "export const x = 1;").length !== 0) throw new Error("findDisablesInSource failed");
if (typeof checkDisables !== "function" || typeof checkRepoDocs !== "function" || typeof checkRuleProbes !== "function") throw new Error("Missing guard helpers");
if (normalizeOxlintRuleCode("eslint(no-console)") !== "no-console") throw new Error("normalizeOxlintRuleCode failed");
if (parseOxlintJsonDiagnostics('{"diagnostics":[]}').length !== 0) throw new Error("parseOxlintJsonDiagnostics failed");
if (typeof mergeOverridesPerFile !== "function" || typeof mergeRestrictedImports !== "function" || typeof mergeRestrictedNames !== "function") {
  throw new Error("Missing scope helpers");
}
if (typeof createReactCompilerLogger !== "function" || typeof collectReactCompilerSkips !== "function" || typeof checkReactCompiler !== "function") {
  throw new Error("Missing React Compiler guard helpers");
}
`,
  );
  await writeFile(
    resolvePath(fixturePath, "guards.config.mts"),
    `import type {
  CheckDisablesOptions,
  CheckDocReferencesOptions,
  CheckReactCompilerOptions,
  NameBan,
  ReactCompilerLogEvent,
  ScopedImportBan,
} from "@kasoa/vite-plus-config/guards";
import {
  checkDocReferences,
  collectReactCompilerSkips,
  createReactCompilerLogger,
  mergeRestrictedImports,
  mergeRestrictedNames,
} from "@kasoa/vite-plus-config/guards";
import { keyName } from "@kasoa/vite-plus-config/oxlint-plugin";

const disableOptions: CheckDisablesOptions = { root: ".", files: ["src/**"], allow: [] };
const docOptions: CheckDocReferencesOptions = { scanCodeForDocs: true };
const compilerOptions: CheckReactCompilerOptions = { root: ".", files: ["src/**/*.tsx"] };
const ban: NameBan = { key: "refetchInterval", message: "No polling." };
const importBan: ScopedImportBan = { files: ["src/**"], paths: [{ name: "fs", message: "Use node:fs." }] };
const events: ReactCompilerLogEvent[] = [];
const logger = createReactCompilerLogger(events);
const skips = collectReactCompilerSkips("", events);
const docs = checkDocReferences(new Map(), docOptions);
const importOverrides = mergeRestrictedImports([importBan], ["src/a.ts"]);
const nameOverrides = mergeRestrictedNames([{ files: ["src/**"], bans: [ban] }], ["src/a.ts"]);
export { compilerOptions, disableOptions, docs, importOverrides, keyName, logger, nameOverrides, skips };
`,
  );
  await run(process.execPath, [resolvePath(fixturePath, "guards-consumer.mjs")], fixturePath);
  await typeCheck(fixturePath);

  await Promise.all([
    linkDependency(fixturePath, "@cloudflare/vitest-plugin"),
    linkDependency(fixturePath, "wrangler"),
  ]);
  await writeFile(
    resolvePath(fixturePath, "cloudflare-consumer.mjs"),
    `import {
  baseToolingConfig,
  cloudflareWorkerRuntimeConfig,
  cloudflareWorkerTestLintConfig,
  composeConfig,
} from "@kasoa/vite-plus-config";
import { createCloudflareTestConfig } from "@kasoa/vite-plus-config/cloudflare-workers";

const testFragment = createCloudflareTestConfig();
if (testFragment.plugins === undefined) throw new Error("Cloudflare test fragment is empty");
const config = composeConfig(baseToolingConfig, cloudflareWorkerRuntimeConfig, cloudflareWorkerTestLintConfig, testFragment);
if (config.plugins === undefined) throw new Error("Cloudflare test fragment did not compose");
`,
  );
  await writeFile(
    resolvePath(fixturePath, "cloudflare.config.mts"),
    `import {
  baseToolingConfig,
  cloudflareWorkerRuntimeConfig,
  cloudflareWorkerTestLintConfig,
  composeConfig,
} from "@kasoa/vite-plus-config";
import type { CloudflareTestConfigOptions } from "@kasoa/vite-plus-config/cloudflare-workers";
import { createCloudflareTestConfig } from "@kasoa/vite-plus-config/cloudflare-workers";

const options = {} satisfies CloudflareTestConfigOptions;
export default composeConfig(baseToolingConfig, cloudflareWorkerRuntimeConfig, cloudflareWorkerTestLintConfig, createCloudflareTestConfig(options));
`,
  );
  await run(process.execPath, [resolvePath(fixturePath, "cloudflare-consumer.mjs")], fixturePath);
  await typeCheck(fixturePath);

  await linkDependency(fixturePath, "vitest-native");
  await writeFile(
    resolvePath(fixturePath, "react-native-consumer.mjs"),
    `import {
  createReactCompilerPlugin,
  createReactNativeTestProject,
} from "@kasoa/vite-plus-config/react-native";

const plugin = createReactCompilerPlugin();
if (plugin.name !== "kasoa:react-compiler") throw new Error("Invalid React Compiler plugin");
const project = createReactNativeTestProject({
  reactCompiler: true,
  jestCompat: true,
  reactNative: { engine: "mock" },
});
if (project.test?.name !== "native") throw new Error("React Native test project missing name");
if (!Array.isArray(project.plugins) || project.plugins.length !== 2) {
  throw new Error("React Native test project missing plugins");
}
`,
  );
  await writeFile(
    resolvePath(fixturePath, "react-native.config.mts"),
    `import type {
  ReactCompilerPluginOptions,
  ReactNativeTestProjectOptions,
} from "@kasoa/vite-plus-config/react-native";
import {
  createReactCompilerPlugin,
  createReactNativeTestProject,
} from "@kasoa/vite-plus-config/react-native";

const compilerOptions = { target: "19" } satisfies ReactCompilerPluginOptions;
const projectOptions = {
  reactCompiler: compilerOptions,
  jestCompat: true,
  reactNative: { engine: "mock" },
} satisfies ReactNativeTestProjectOptions;
export const plugin = createReactCompilerPlugin(compilerOptions);
export default createReactNativeTestProject(projectOptions);
`,
  );
  await run(process.execPath, [resolvePath(fixturePath, "react-native-consumer.mjs")], fixturePath);
  await typeCheck(fixturePath);

  // Oxlint loads Kasoa's own rules and bundled JS plugins from the packed package.
  await writeFile(
    resolvePath(fixturePath, "vite.config.mjs"),
    `import { baseToolingConfig, composeConfig, playwrightTestLintConfig, reactCoreConfig } from "@kasoa/vite-plus-config";

export default composeConfig(baseToolingConfig, reactCoreConfig, playwrightTestLintConfig, { lint: { options: { typeAware: false, typeCheck: false } } });
`,
  );
  await writeFile(resolvePath(fixturePath, "package.json"), '{"private":true,"type":"module"}\n');
  await writeFile(
    resolvePath(fixturePath, "shadowed.mjs"),
    "export const Symbol = 1;\nPromise.resolve().catch(() => {});\n",
  );
  await writeFile(
    resolvePath(fixturePath, "e2e.spec.mjs"),
    "export async function journey(page) { await page.waitForTimeout(100); }\n",
  );
  await writeFile(
    resolvePath(fixturePath, "derived.jsx"),
    'import { useEffect, useState } from "react";\nexport function useDerived(x) { const [y, setY] = useState(0); useEffect(() => { setY(x * 2); }, [x]); return y; }\n',
  );
  const lint = spawnSync(
    resolvePath(packageNodeModules, ".bin/vp"),
    ["lint", "--format", "unix", "shadowed.mjs", "e2e.spec.mjs", "derived.jsx"],
    { cwd: fixturePath, encoding: "utf8" },
  );

  const lintOutput = `${lint.stdout}${lint.stderr}`;
  if (
    !lintOutput.includes("[Error/kasoa(no-shadowed-globals)]") ||
    !lintOutput.includes("[Error/kasoa(empty-catch-reason)]") ||
    !lintOutput.includes("[Error/playwright(no-wait-for-timeout)]") ||
    !lintOutput.includes("[Error/react-you-might-not-need-an-effect(no-derived-state)]")
  ) {
    throw new Error(`The packed lint plugins did not run expected rules:\n${lintOutput}`);
  }
} finally {
  await rm(fixturePath, { force: true, recursive: true });
}
