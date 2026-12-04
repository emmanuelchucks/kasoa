import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

interface LintResult {
  readonly output: string;
  readonly status: number | null;
}

const workspaceRoot = resolve(import.meta.dirname, "../../..");
const packageEntry = resolve(import.meta.dirname, "index.ts");
const cloudflarePackageEntry = resolve(import.meta.dirname, "cloudflare-workers/index.ts");
const reactNativePackageEntry = resolve(import.meta.dirname, "react-native/index.ts");
const vpPath = resolve(workspaceRoot, "node_modules/.bin/vp");
let fixturePath = "";

async function writeFixtureFile(name: string, contents: string): Promise<void> {
  await writeFile(resolve(fixturePath, name), contents);
}

async function useCloudflareTestFragments(): Promise<void> {
  await writeFixtureFile(
    "vite.config.ts",
    [
      `import { baseToolingConfig, cloudflareWorkerRuntimeConfig, cloudflareWorkerTestLintConfig, composeConfig } from ${JSON.stringify(packageEntry)};`,
      `import { createCloudflareTestConfig } from ${JSON.stringify(cloudflarePackageEntry)};`,
      "export default composeConfig(baseToolingConfig, cloudflareWorkerRuntimeConfig, cloudflareWorkerTestLintConfig, createCloudflareTestConfig());",
      "",
    ].join("\n"),
  );
}

async function useFragments(
  names: readonly string[],
  override = "{}",
  extraImports: readonly string[] = [],
): Promise<void> {
  await writeFixtureFile(
    "vite.config.ts",
    [
      `import { ${["composeConfig", ...names, ...extraImports].join(", ")} } from ${JSON.stringify(packageEntry)};`,
      `export default composeConfig(${names.join(", ")}, ${override}, { lint: { options: { typeAware: false, typeCheck: false } } });`,
      "",
    ].join("\n"),
  );
}

async function useTypeAwareFragments(names: readonly string[]): Promise<void> {
  await writeFixtureFile(
    "vite.config.ts",
    [
      `import { ${["composeConfig", ...names].join(", ")} } from ${JSON.stringify(packageEntry)};`,
      `export default composeConfig(${names.join(", ")});`,
      "",
    ].join("\n"),
  );
}

function runVp(...args: readonly string[]): LintResult {
  const result = spawnSync(vpPath, args, {
    cwd: fixturePath,
    encoding: "utf8",
  });

  return {
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
  };
}

function lint(...files: readonly string[]): LintResult {
  return runVp("lint", "--format", "unix", ...files);
}

function format(...files: readonly string[]): LintResult {
  return runVp("fmt", "--check", "--no-error-on-unmatched-pattern", ...files);
}

function lintIgnored(file: string): LintResult {
  return runVp("lint", "--format", "unix", "--no-error-on-unmatched-pattern", file);
}

function expectUndefinedGlobal(result: LintResult, name: string): void {
  expect(result.status).toBe(1);
  expect(result.output).toContain(`'${name}' is not defined. [Error/eslint(no-undef)]`);
}

// Each lint starts Oxlint and its JS plugin host, and several tests lint many times.
describe("composable configuration fragments", { timeout: 20_000 }, () => {
  beforeAll(async () => {
    const temporaryRoot = resolve(homedir(), "tmp");

    await mkdir(temporaryRoot, { recursive: true });
    fixturePath = await mkdtemp(resolve(temporaryRoot, "kasoa-fragments-"));
    await Promise.all([
      mkdir(resolve(fixturePath, ".expo")),
      mkdir(resolve(fixturePath, "test")),
      mkdir(resolve(fixturePath, "testing/react-native"), { recursive: true }),
      mkdir(resolve(fixturePath, "apps/mobile"), { recursive: true }),
      mkdir(resolve(fixturePath, "apps/server"), { recursive: true }),
    ]);
    await symlink(resolve(workspaceRoot, "node_modules"), resolve(fixturePath, "node_modules"));
    await Promise.all([
      writeFixtureFile("package.json", '{"private":true,"type":"module"}\n'),
      writeFixtureFile(
        "tsconfig.json",
        '{"compilerOptions":{"strict":true,"noEmit":true,"module":"Preserve","moduleResolution":"Bundler","jsx":"preserve","lib":["ESNext","DOM","WebWorker"],"types":["node"]},"include":["**/*"]}\n',
      ),
      writeFixtureFile(
        "runtime.d.ts",
        "declare const __DEV__: boolean;\ndeclare class HTMLRewriter {}\ndeclare class WebSocketPair {}\n",
      ),
      writeFixtureFile(
        "jsx.d.ts",
        "declare namespace JSX {\n  type Element = unknown;\n  interface IntrinsicElements {\n    div: { children?: string };\n    View: { children?: string; role?: string };\n  }\n}\n",
      ),
      writeFixtureFile(
        "view.ts",
        'export function View(_props: JSX.IntrinsicElements["View"]): JSX.Element {\n  return undefined;\n}\n',
      ),
      writeFixtureFile(
        "node.ts",
        'export const cwd = process.cwd();\nexport const bytes = Buffer.from("ready");\nconsole.info(cwd);\n',
      ),
      writeFixtureFile("dom.ts", "export const title = document.title;\n"),
      writeFixtureFile("worker.ts", "export const cacheStorage = caches;\n"),
      writeFixtureFile("worker-configuration.d.ts", "declare   const generated:any\n"),
      writeFixtureFile(".expo/generated.ts", "export   const generated:any=document.title\n"),
      writeFixtureFile(
        "wrangler.jsonc",
        '{"name":"kasoa-workerd-test","main":"worker-entry.ts","compatibility_date":"2026-08-08"}\n',
      ),
      writeFixtureFile(
        "worker-entry.ts",
        'export default {\n  fetch(): Response {\n    return new Response("ok");\n  },\n};\n',
      ),
      writeFixtureFile(
        "workerd.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("runs in workerd", () => {\n  expect([caches, new WebSocketPair()]).toHaveLength(2);\n});\n',
      ),
      writeFixtureFile(
        "cloudflare.ts",
        "export const pair = new WebSocketPair();\nexport const rewriter = new HTMLRewriter();\n",
      ),
      writeFixtureFile(
        "custom-tree.ts",
        'export function append(tree: { readonly appendChild: (value: string) => void }): void {\n  tree.appendChild("leaf");\n}\n',
      ),
      writeFixtureFile(
        "web.tsx",
        "export function Screen(): JSX.Element {\n  return <div>{document.title}</div>;\n}\n",
      ),
      writeFixtureFile(
        "react-compiler-violation.tsx",
        "export function CompilerViolation(): JSX.Element {\n  return <div>{Date.now()}</div>;\n}\n",
      ),
      writeFixtureFile(
        "native.tsx",
        'import { View } from "./view.ts";\n\nexport const signal = AbortSignal.abort();\nexport const url = new URL("https://example.com");\nexport const request = new Request(url);\nexport const timer = setTimeout(() => console.info(crypto.randomUUID()), 100);\n\nexport function Screen(): JSX.Element {\n  return <View role="button">{__DEV__ ? process.env.NODE_ENV : "ready"}</View>;\n}\n',
      ),
      writeFixtureFile(
        "native-supported-arrays.ts",
        "const values = [3, 1, 2];\n\nexport const reversed = values.toReversed();\nexport const sorted = [...values].sort((left, right) => left - right);\n",
      ),
      writeFixtureFile(
        "native-unsupported-runtime.ts",
        'const values = [3, 1, 2];\n\nexport const sorted = values.toSorted((left, right) => left - right);\nexport const relativeTime = new Intl.RelativeTimeFormat("en");\nexport const plurals = new Intl.PluralRules("en");\nexport const lists = new Intl.ListFormat("en");\nexport const today = Temporal.Now.plainDateISO();\nexport const ids = Array.from("<@a>".matchAll(/<@(?<id>\\w+)>/gu), (match) => match.groups?.id);\n',
      ),
      writeFixtureFile(
        "native-mutating-sort.ts",
        "const values = [3, 1, 2];\n\nexport const sorted = values.sort((left, right) => left - right);\n",
      ),
      writeFixtureFile(
        "web-profile.tsx",
        "function useThing(): void {}\n\nexport function WebProfile(ready: boolean): string {\n  if (ready) useThing();\n  return document.title;\n}\n",
      ),
      writeFixtureFile(
        "native-profile.tsx",
        "function useThing(): void {}\n\nexport function NativeProfile(ready: boolean): boolean {\n  if (ready) useThing();\n  setImmediate(() => console.info(FileReader, XMLHttpRequest, performance.now()));\n  alert('ready');\n  return __DEV__;\n}\n\nexport const invalid = [document.title, localStorage.length];\n",
      ),
      writeFixtureFile(
        "tool.config.ts",
        "export const cwd = process.cwd();\nexport const title = document.title;\n",
      ),
      writeFixtureFile(
        "tool.cjs",
        'const { basename } = require("node:path");\n\nmodule.exports = basename(__dirname);\n',
      ),
      writeFixtureFile("node-tool.config.ts", "export const cwd = process.cwd();\n"),
      writeFixtureFile(
        "browser-runtime.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("uses the browser", () => {\n  expect(document.title).toBe("");\n});\n',
      ),
      writeFixtureFile(
        "worker-runtime.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("uses workerd", () => {\n  expect([new WebSocketPair(), caches]).toHaveLength(2);\n});\n',
      ),
      writeFixtureFile(
        "node-runtime.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("uses Node", () => {\n  expect(process.cwd().length).toBeGreaterThanOrEqual(0);\n});\n',
      ),
      writeFixtureFile(
        "component.test.ts",
        'import { expect, test } from "vite-plus/test";\n\nfunction useThing(): void {}\nfunction Widget(ready: boolean): null {\n  if (ready) useThing();\n  return null;\n}\n\ntest("renders", () => {\n  expect(Widget(true)).toBe(null);\n});\n',
      ),
      writeFixtureFile(
        "dom-default.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("uses the configured runtime", () => {\n  expect(document.title).toBe("");\n});\n',
      ),
      writeFixtureFile(
        "padding.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("one", () => {\n  expect(1).toBe(1);\n});\ntest("two", () => {\n  expect(2).toBe(2);\n});\n',
      ),
      writeFixtureFile(
        "parameters.ts",
        'export function join(first: string, second: string, third: string, fourth: string): string {\n  return [first, second, third, fourth].join("");\n}\n',
      ),
      writeFixtureFile(
        "commented-empty.ts",
        "export function intentional(value: boolean): boolean {\n  if (value) {\n    // This block intentionally does nothing.\n  }\n  return value;\n}\n",
      ),
      writeFixtureFile(
        "accidental-empty.ts",
        "export function accidental(value: boolean): boolean {\n  if (value) {}\n  return value;\n}\n",
      ),
      writeFixtureFile(
        "protocol.ts",
        'import { basename } from "path";\n\nexport const filename = basename("directory/file.ts");\n',
      ),
      writeFixtureFile(
        "protocol.config.ts",
        'import { basename } from "path";\n\nexport const filename = basename("directory/file.ts");\n',
      ),
      writeFixtureFile(
        "nested.ts",
        "export const nested = [1].map((first) =>\n  [first].map((second) => [second].map((third) => [third].map((fourth) => fourth))),\n);\n",
      ),
      writeFixtureFile(
        "nested.test.ts",
        "export const nested = [1].map((first) =>\n  [first].map((second) => [second].map((third) => [third].map((fourth) => fourth))),\n);\n",
      ),
      writeFixtureFile(
        "unsafe-assertion.ts",
        "export function narrow(value: number | string): number {\n  return value as number;\n}\n",
      ),
      writeFixtureFile(
        "safe-type-guard.ts",
        'export function narrow(value: number | string): number | undefined {\n  return typeof value === "number" ? value : undefined;\n}\n',
      ),
      writeFixtureFile(
        "reflect.ts",
        'Reflect.get({}, "value");\nReflect.apply(() => undefined, undefined, []);\n',
      ),
      writeFixtureFile(
        "module-replacement.test.ts",
        'import { vi } from "vite-plus/test";\n\nvi.mock(import("./dependency.ts"));\n',
      ),
      writeFixtureFile(
        "vitest.setup.ts",
        'import { vi } from "vite-plus/test";\n\nvi.mock("react-native", () => ({ View: "View" }));\n',
      ),
      writeFixtureFile(
        "rn-vitest-native.test.ts",
        'import { Platform } from "react-native";\nimport { expect, test } from "vite-plus/test";\n\ntest("runs with vitest-native", () => {\n  expect(Platform.OS).toBe("ios");\n});\n',
      ),
      writeFixtureFile(
        "kasoa-universal.ts",
        "// eslint-disable-next-line no-console\nexport const Symbol = 1;\n",
      ),
      writeFixtureFile(
        "effect-component.tsx",
        'import { useEffect } from "react";\n\nexport function Card(): JSX.Element {\n  useEffect(() => undefined, []);\n  return <div />;\n}\n',
      ),
      writeFixtureFile(
        "derived-effect.tsx",
        'import { useEffect, useState } from "react";\n\nexport function useDerived(value: number): number {\n  const [copy, setCopy] = useState(0);\n  useEffect(() => {\n    setCopy(value * 2);\n  }, [value]);\n  return copy;\n}\n',
      ),
      writeFixtureFile(
        "native-list.tsx",
        'import { FlatList } from "react-native";\n\nexport const List = FlatList;\n',
      ),
      writeFixtureFile("dynamic-import.ts", 'export const lazy = import("./dependency.ts");\n'),
      writeFixtureFile(
        "apps/mobile/mock.test.ts",
        'import { vi } from "vite-plus/test";\n\nvi.mock("react-native", () => ({ View: "View" }));\n',
      ),
      writeFixtureFile(
        "apps/server/mock.test.ts",
        'import { vi } from "vite-plus/test";\n\nvi.mock(import("../../dependency.ts"));\n',
      ),
      writeFixtureFile(
        "test/setup.ts",
        'import { vi } from "vite-plus/test";\n\nvi.mock("expo-router", () => ({ useRouter: () => ({}) }));\n',
      ),
      writeFixtureFile(
        "fetch-no-timeout.ts",
        'export const load = async (): Promise<Response> => fetch("https://example.com");\n',
      ),
      writeFixtureFile(
        "error-handling.ts",
        'export function handle(): string {\n  try {\n    return "ok";\n  } catch (error) {\n    if (error instanceof Error && error.message.includes("UNIQUE")) return "dup";\n    return String(error);\n  }\n}\n',
      ),
      writeFixtureFile("hex-literal.ts", "export const mask = 0xff;\n"),
      writeFixtureFile(
        "playwright-flake.spec.ts",
        "export async function journey(page: { waitForTimeout: (ms: number) => Promise<void> }): Promise<void> {\n  await page.waitForTimeout(500);\n}\n",
      ),
      writeFixtureFile(
        "sequential-await.ts",
        "export async function runInOrder(items: readonly number[]): Promise<number[]> {\n  const out: number[] = [];\n  for (const item of items) {\n    out.push(await Promise.resolve(item));\n  }\n  return out;\n}\n",
      ),
      writeFixtureFile(
        "post-message.ts",
        'export function send(port: { postMessage: (value: string) => void }): void {\n  port.postMessage("ready");\n}\n',
      ),
      writeFixtureFile(
        "vitest-import.ts",
        'import { vi } from "vitest";\n\nexport const spy = vi;\n',
      ),
      writeFixtureFile(
        "vitest-subpath.test.ts",
        'import type { Task } from "vitest/node";\n\nexport type Entry = Task;\n',
      ),
      writeFixtureFile(
        "playwright.spec.ts",
        "export function journey(): [string, string] {\n  return [process.cwd(), document.title];\n}\n",
      ),
      writeFixtureFile(
        "empty-catch.ts",
        "export function fire(): Promise<void> {\n  return Promise.resolve().catch(() => {});\n}\n",
      ),
      writeFixtureFile(
        "compiled-render.tsx",
        "function useValue(): number {\n  return 1;\n}\n\nexport const form = {\n  render: (): JSX.Element => <div>{useValue()}</div>,\n};\n",
      ),
      writeFixtureFile(
        "short-timeout.test.ts",
        'import { expect, test } from "vite-plus/test";\n\ntest("too short", () => {\n  expect(1).toBe(1);\n}, 1000);\n',
      ),
      writeFixtureFile(
        "unnamed-control.tsx",
        'import { Pressable } from "react-native";\n\nexport function IconButton(): JSX.Element {\n  return <Pressable />;\n}\n',
      ),
      writeFixtureFile(
        "whole-env.ts",
        "declare class DurableObject<E = unknown> {\n  env: E;\n}\ninterface Env {\n  KV: string;\n}\nexport class Room extends DurableObject<Env> {\n  read(): string {\n    return this.env.KV;\n  }\n}\n",
      ),
      writeFixtureFile("restricted-name.ts", "export const query = { refetchInterval: 1000 };\n"),
    ]);
  });

  afterAll(async () => {
    await rm(fixturePath, { force: true, recursive: true });
  });

  it("keeps Node source inside the Node runtime", async () => {
    await useFragments(["baseToolingConfig", "nodeRuntimeConfig", "nodeTestLintConfig"]);

    expect(lint("node.ts", "custom-tree.ts")).toStrictEqual({ output: "", status: 0 });
    expectUndefinedGlobal(lint("dom.ts"), "document");
    expectUndefinedGlobal(lint("worker.ts"), "caches");
    expectUndefinedGlobal(lint("cloudflare.ts"), "WebSocketPair");
  });

  it("separates browser source from Node configuration and tests", async () => {
    await useFragments([
      "baseToolingConfig",
      "browserRuntimeConfig",
      "reactCoreConfig",
      "reactDomConfig",
      "nodeTestLintConfig",
    ]);

    expect(lint("web.tsx", "node-tool.config.ts")).toStrictEqual({ output: "", status: 0 });

    const compilerResult = lint("react-compiler-violation.tsx");

    expect(compilerResult.status).toBe(1);
    expect(compilerResult.output).toContain("[Error/react(purity)]");
    expectUndefinedGlobal(lint("tool.config.ts"), "document");
    expectUndefinedGlobal(lint("dom-default.test.ts"), "document");

    const componentResult = lint("component.test.ts");

    expect(componentResult.status).toBe(1);
    expect(componentResult.output).toContain("[Error/react-hooks(rules-of-hooks)]");
  });

  it("keeps React Native separate from DOM and Worker APIs", async () => {
    await useFragments([
      "baseToolingConfig",
      "reactCoreConfig",
      "reactNativeRuntimeConfig",
      "reactNativeTestLintConfig",
    ]);

    expect(lint("native.tsx", "native-supported-arrays.ts", "tool.cjs")).toStrictEqual({
      output: "",
      status: 0,
    });

    const unsupportedRuntimeResult = lint("native-unsupported-runtime.ts");

    expect(unsupportedRuntimeResult.status).toBe(1);
    expect(unsupportedRuntimeResult.output).toContain("'toSorted' is restricted from being used.");
    expect(unsupportedRuntimeResult.output).toContain("'matchAll' is restricted from being used.");
    expect(unsupportedRuntimeResult.output).toContain(
      "'Intl.RelativeTimeFormat' is restricted from being used.",
    );
    expect(unsupportedRuntimeResult.output).toContain(
      "'Intl.PluralRules' is restricted from being used.",
    );
    expect(unsupportedRuntimeResult.output).toContain(
      "'Intl.ListFormat' is restricted from being used.",
    );
    expect(unsupportedRuntimeResult.output).toContain("Hermes lacks Temporal; use Date.");
    expect(
      unsupportedRuntimeResult.output.match(/\[Error\/eslint\(no-restricted-properties\)\]/gu),
    ).toHaveLength(5);

    const mutatingSortResult = lint("native-mutating-sort.ts");

    expect(mutatingSortResult.status).toBe(1);
    expect(mutatingSortResult.output).toContain("[Error/unicorn(no-array-sort)]");

    const reflectResult = lint("reflect.ts");

    expect(reflectResult.status).toBe(1);
    expect(reflectResult.output).toContain("'Reflect.get' is restricted from being used.");
    expect(reflectResult.output).toContain("'Reflect.apply' is restricted from being used.");
    expectUndefinedGlobal(lint("dom.ts"), "document");
    expectUndefinedGlobal(lint("worker.ts"), "caches");
    expectUndefinedGlobal(lint("cloudflare.ts"), "WebSocketPair");
  });

  it("keeps module mocks out of Node tests", async () => {
    await useFragments(["baseToolingConfig", "nodeRuntimeConfig", "nodeTestLintConfig"]);

    const result = lint("module-replacement.test.ts");

    expect(result.status).toBe(1);
    expect(result.output).toContain("[Error/vitest(no-restricted-vi-methods)]");
  });

  it("lets React Native Vitest tests mock external/native modules while banning internal mocks", async () => {
    await useFragments([
      "baseToolingConfig",
      "reactCoreConfig",
      "reactNativeRuntimeConfig",
      "reactNativeTestLintConfig",
    ]);

    expect(lint("vitest.setup.ts")).toStrictEqual({ output: "", status: 0 });
    expect(lint("test/setup.ts")).toStrictEqual({ output: "", status: 0 });

    const internalMock = lint("module-replacement.test.ts");
    expect(internalMock.status).toBe(1);
    expect(internalMock.output).toContain("[Error/kasoa(no-internal-test-mocks)]");
  });

  it("scopes React Native Vitest tests to their app in a workspace", async () => {
    await useFragments(
      ["baseToolingConfig", "nodeTestLintConfig"],
      `{ lint: { overrides: [
        { files: ["apps/mobile/**"], excludeFiles: [...RUNTIME_OVERRIDE_EXCLUDE_FILES], ...reactNativeLint },
        { files: TEST_FILES.map((pattern) => \`apps/mobile/\${pattern}\`), ...reactNativeTestLint },
        { files: ["apps/server/**"], excludeFiles: [...RUNTIME_OVERRIDE_EXCLUDE_FILES], ...cloudflareWorkerLint },
      ] } }`,
      [
        "RUNTIME_OVERRIDE_EXCLUDE_FILES",
        "TEST_FILES",
        "cloudflareWorkerLint",
        "reactNativeLint",
        "reactNativeTestLint",
      ],
    );

    expect(lint("apps/mobile/mock.test.ts")).toStrictEqual({ output: "", status: 0 });

    const serverResult = lint("apps/server/mock.test.ts");

    expect(serverResult.status).toBe(1);
    expect(serverResult.output).toContain("[Error/vitest(no-restricted-vi-methods)]");
  });

  it("executes a standalone vitest-native project via createReactNativeTestProject", async () => {
    await writeFixtureFile(
      "vitest.native.config.mts",
      [
        `import { createReactNativeTestProject } from ${JSON.stringify(reactNativePackageEntry)};`,
        'export default createReactNativeTestProject({ reactNative: { engine: "mock" }, test: { include: ["rn-vitest-native.test.ts"] } });',
        "",
      ].join("\n"),
    );
    await writeFixtureFile(
      "vite.config.ts",
      [
        `import { baseToolingConfig, composeConfig, reactCoreConfig, reactNativeRuntimeConfig, reactNativeTestLintConfig } from ${JSON.stringify(packageEntry)};`,
        'export default composeConfig(baseToolingConfig, reactCoreConfig, reactNativeRuntimeConfig, reactNativeTestLintConfig, { test: { projects: ["./vitest.native.config.mts"] } });',
        "",
      ].join("\n"),
    );

    try {
      const result = runVp("test", "rn-vitest-native.test.ts", "--run");
      expect(result.status).toBe(0);
    } finally {
      await rm(resolve(fixturePath, "vitest.native.config.mts"), { force: true });
    }
  });

  it("provides complete React profiles for workspace overrides", async () => {
    await useFragments(
      ["baseToolingConfig"],
      '{ lint: { overrides: [{ files: ["web-profile.tsx"], ...reactWebLint }, { files: ["native-profile.tsx"], ...reactNativeLint }] } }',
      ["reactNativeLint", "reactWebLint"],
    );

    const webResult = lint("web-profile.tsx");

    expect(webResult.status).toBe(1);
    expect(webResult.output).toContain("[Error/react-hooks(rules-of-hooks)]");
    expect(webResult.output).not.toContain("'document' is not defined");

    const nativeResult = lint("native-profile.tsx");

    expect(nativeResult.status).toBe(1);
    expect(nativeResult.output).toContain("[Error/react-hooks(rules-of-hooks)]");
    expect(nativeResult.output).toContain("'document' is not defined");
    expect(nativeResult.output).toContain("'localStorage' is not defined");
    expect(nativeResult.output).not.toContain("'alert' is not defined");
    expect(nativeResult.output).not.toContain("'FileReader' is not defined");
    expect(nativeResult.output).not.toContain("'performance' is not defined");
    expect(nativeResult.output).not.toContain("'setImmediate' is not defined");
    expect(nativeResult.output).not.toContain("'XMLHttpRequest' is not defined");
    expect(nativeResult.output).not.toContain("'__DEV__' is not defined");
  });

  it("applies Kasoa's own rules where each profile calls for them", async () => {
    await useFragments(["baseToolingConfig", "reactCoreConfig"]);

    const universalResult = lint("kasoa-universal.ts", "empty-catch.ts", "error-handling.ts");

    expect(universalResult.output).toContain("[Error/kasoa(disable-reason)]");
    expect(universalResult.output).toContain("[Error/kasoa(empty-catch-reason)]");
    expect(universalResult.output).toContain("[Error/kasoa(no-shadowed-globals)]");
    expect(universalResult.output).toContain("[Error/kasoa(no-stringified-error)]");
    expect(universalResult.output).toContain("[Error/kasoa(no-error-text-matching)]");
    expect(lint("hex-literal.ts")).toStrictEqual({ output: "", status: 0 });
    expect(lint("effect-component.tsx").output).toContain("[Error/kasoa(effects-in-hooks)]");
    expect(lint("derived-effect.tsx").output).toContain(
      "[Error/react-you-might-not-need-an-effect(no-derived-state)]",
    );
    expect(lint("compiled-render.tsx").output).toContain("[Error/kasoa(compiled-render)]");
    expect(lint("native-list.tsx", "dynamic-import.ts").output).not.toContain("[Error/kasoa(");

    await useFragments(["baseToolingConfig", "reactCoreConfig", "reactNativeRuntimeConfig"]);

    expect(lint("native-list.tsx").output).toContain("[Error/kasoa(legend-list-only)]");
    expect(lint("dynamic-import.ts").output).toContain("[Error/kasoa(no-dynamic-import)]");
    expect(lint("unnamed-control.tsx").output).toContain("[Error/kasoa(control-has-name)]");

    await useFragments(["baseToolingConfig", "cloudflareWorkerRuntimeConfig"]);

    expect(lint("dynamic-import.ts").output).not.toContain("[Error/kasoa(no-dynamic-import)]");
    expect(lint("whole-env.ts").output).toContain("[Error/kasoa(whole-env)]");
    expect(lint("fetch-no-timeout.ts").output).toContain("[Error/kasoa(fetch-timeout)]");

    await useFragments(["baseToolingConfig", "nodeRuntimeConfig", "nodeTestLintConfig"]);

    expect(lint("fetch-no-timeout.ts").output).toContain("[Error/kasoa(fetch-timeout)]");
    expect(lint("short-timeout.test.ts").output).toContain("[Error/kasoa(test-timeout)]");
  });

  it("allows sequential awaits and non-window postMessage while banning vitest imports", async () => {
    await useFragments(["baseToolingConfig", "nodeRuntimeConfig", "nodeTestLintConfig"]);

    expect(lint("sequential-await.ts", "post-message.ts")).toStrictEqual({ output: "", status: 0 });

    const helperImport = lint("vitest-import.ts");
    expect(helperImport.status).toBe(1);
    expect(helperImport.output).toContain("[Error/eslint(no-restricted-imports)]");

    const subpathImport = lint("vitest-subpath.test.ts");
    expect(subpathImport.status).toBe(1);
    expect(subpathImport.output).toContain("[Error/eslint(no-restricted-imports)]");
  });

  it("supports Playwright tests with Node and browser globals and Playwright rules", async () => {
    await useFragments(["baseToolingConfig", "browserRuntimeConfig", "playwrightTestLintConfig"]);

    expect(lint("playwright.spec.ts")).toStrictEqual({ output: "", status: 0 });
    expect(lint("playwright-flake.spec.ts").output).toContain(
      "[Error/playwright(no-wait-for-timeout)]",
    );
    expectUndefinedGlobal(lint("cloudflare.ts"), "WebSocketPair");
  });

  it("supports opt-in kasoa/restricted-names rules", async () => {
    await useFragments(
      ["baseToolingConfig"],
      '{ lint: { rules: { "kasoa/restricted-names": ["error", { key: "refetchInterval", message: "No polling." }] } } }',
    );

    const result = lint("restricted-name.ts");
    expect(result.status).toBe(1);
    expect(result.output).toContain("[Error/kasoa(restricted-names)]");
  });

  it("applies Kasoa's own rules through profiles in workspace overrides", async () => {
    await useFragments(
      ["baseToolingConfig"],
      '{ lint: { overrides: [{ files: ["native-list.tsx", "effect-component.tsx", "dynamic-import.ts"], ...reactNativeLint }] } }',
      ["reactNativeLint"],
    );

    expect(lint("native-list.tsx").output).toContain("[Error/kasoa(legend-list-only)]");
    expect(lint("effect-component.tsx").output).toContain("[Error/kasoa(effects-in-hooks)]");
    expect(lint("dynamic-import.ts").output).toContain("[Error/kasoa(no-dynamic-import)]");
  });

  it("keeps Worker source separate from Node and the DOM", async () => {
    await useFragments([
      "baseToolingConfig",
      "cloudflareWorkerRuntimeConfig",
      "cloudflareWorkerTestLintConfig",
    ]);

    expect(lint("cloudflare.ts", "worker.ts")).toStrictEqual({ output: "", status: 0 });
    expectUndefinedGlobal(lint("node.ts"), "process");
    expectUndefinedGlobal(lint("dom.ts"), "document");
    expectUndefinedGlobal(lint("tool.config.ts"), "document");
  });

  it("applies browser and Worker environments to their test files", async () => {
    await useFragments(["baseToolingConfig", "browserTestLintConfig"]);

    expect(lint("browser-runtime.test.ts")).toStrictEqual({ output: "", status: 0 });
    expectUndefinedGlobal(lint("node-runtime.test.ts"), "process");

    await useFragments(["baseToolingConfig", "cloudflareWorkerTestLintConfig"]);

    expect(lint("worker-runtime.test.ts")).toStrictEqual({ output: "", status: 0 });
    expectUndefinedGlobal(lint("node-runtime.test.ts"), "process");
  });

  it("executes the Cloudflare test fragment in workerd", async () => {
    await useCloudflareTestFragments();

    expect(runVp("test", "workerd.test.ts", "--run").status).toBe(0);
  });

  it("reads cloudflare.config.ts when the project uses the cf CLI", async () => {
    await useCloudflareTestFragments();
    await writeFixtureFile(
      "cloudflare.config.ts",
      'export default { worker: { name: "kasoa-cf-test", compatibilityDate: "2026-08-08", entrypoint: "./worker-entry.ts", env: { CONFIG_SOURCE: { type: "text", value: "cloudflare.config.ts" } } } };\n',
    );
    await writeFixtureFile(
      "cf-config.test.ts",
      'import { env } from "cloudflare:workers";\nimport { expect, test } from "vite-plus/test";\n\ntest("uses cloudflare.config.ts", () => {\n  expect(Reflect.get(env, "CONFIG_SOURCE")).toBe("cloudflare.config.ts");\n});\n',
    );

    try {
      expect(runVp("test", "cf-config.test.ts", "--run").status).toBe(0);
    } finally {
      await rm(resolve(fixturePath, "cloudflare.config.ts"));
      await rm(resolve(fixturePath, "cf-config.test.ts"));
    }
  });

  it("keeps generated Worker and Expo files outside checks", async () => {
    await useFragments(["baseToolingConfig"]);

    const workerControl = lint("worker-configuration.d.ts");

    expect(workerControl.status).toBe(1);
    expect(workerControl.output).toContain("[Error/typescript(no-explicit-any)]");

    await useFragments(["baseToolingConfig", "cloudflareWorkerGeneratedConfig"]);

    const workerFormatResult = format("worker-configuration.d.ts");

    expect(workerFormatResult.status).toBe(0);
    expect(workerFormatResult.output).toContain("No files found matching the given patterns.");
    expect(lintIgnored("worker-configuration.d.ts").status).toBe(0);

    await useFragments(["baseToolingConfig", "reactNativeRuntimeConfig"]);

    const expoControl = lint(".expo/generated.ts");

    expect(expoControl.status).toBe(1);
    expect(expoControl.output).toContain("[Error/typescript(no-explicit-any)]");

    await useFragments([
      "baseToolingConfig",
      "reactNativeRuntimeConfig",
      "reactNativeGeneratedConfig",
    ]);

    expect(format(".expo/generated.ts").status).toBe(0);
    expect(lintIgnored(".expo/generated.ts").status).toBe(0);
  }, 15_000);

  it("enforces type-aware assertion safety", async () => {
    await useTypeAwareFragments(["baseToolingConfig"]);

    expect(lint("safe-type-guard.ts")).toStrictEqual({ output: "", status: 0 });

    const assertionResult = lint("unsafe-assertion.ts");

    expect(assertionResult.status).toBe(1);
    expect(assertionResult.output).toContain("[Error/typescript(no-unsafe-type-assertion)]");
  });

  it("composes universal, Node, and test policy without conflicting scopes", async () => {
    await useFragments(["baseToolingConfig"]);

    expect(lint("commented-empty.ts", "protocol.ts")).toStrictEqual({ output: "", status: 0 });

    const reflectResult = lint("reflect.ts");

    expect(reflectResult.status).toBe(1);
    expect(reflectResult.output).toContain("'Reflect.get' is restricted from being used.");
    expect(reflectResult.output).toContain("'Reflect.apply' is restricted from being used.");

    const emptyResult = lint("accidental-empty.ts");

    expect(emptyResult.status).toBe(1);
    expect(emptyResult.output).toContain("[Error/eslint(no-empty)]");

    const configResult = lint("protocol.config.ts");

    expect(configResult.status).toBe(1);
    expect(configResult.output).toContain("[Error/unicorn(prefer-node-protocol)]");

    await useFragments(["baseToolingConfig", "nodeRuntimeConfig", "nodeTestLintConfig"]);

    const nodeResult = lint("protocol.ts", "nested.ts");

    expect(nodeResult.status).toBe(1);
    expect(nodeResult.output).toContain("[Error/unicorn(prefer-node-protocol)]");
    expect(nodeResult.output).toContain("[Error/eslint(max-nested-callbacks)]");
    expect(lint("nested.test.ts")).toStrictEqual({ output: "", status: 0 });
  });

  it("lets consumer rules replace inherited rule tuples atomically", async () => {
    await useFragments(["baseToolingConfig"]);

    const defaultResult = lint("parameters.ts");

    expect(defaultResult.status).toBe(1);
    expect(defaultResult.output).toContain("[Error/eslint(max-params)]");

    await useFragments(
      ["baseToolingConfig"],
      '{ lint: { rules: { "max-params": ["error", { max: 4 }] } } }',
    );

    expect(lint("parameters.ts")).toStrictEqual({ output: "", status: 0 });
  });

  it("lets consumers build a transparent test-policy override", async () => {
    await useFragments(
      ["baseToolingConfig"],
      '{ lint: { overrides: [{ files: [...TEST_FILES], ...nodeTestLint, rules: { ...nodeTestLint.rules, "vitest/padding-around-test-blocks": "off" } }] } }',
      ["TEST_FILES", "nodeTestLint"],
    );

    const result = lint("padding.test.ts");

    expect(result).toStrictEqual({ output: "", status: 0 });
  });

  it("isolates runtime rules across overrides without leaking between runtimes", async () => {
    await mkdir(resolve(fixturePath, "web"), { recursive: true });
    await writeFixtureFile(
      "web/client-fetch.ts",
      'export async function loadData(): Promise<Response> {\n  return fetch("/api/data");\n}\n',
    );
    await writeFixtureFile(
      "worker-fetch.ts",
      'export async function fetchRemote(): Promise<Response> {\n  return fetch("https://example.com");\n}\n',
    );
    await writeFixtureFile(
      "node-sorted.test.ts",
      'import { expect, test } from "vite-plus/test";\n\ntest("uses Node toSorted", () => {\n  const items = [2, 1].toSorted((a, b) => a - b);\n  expect(items).toStrictEqual([1, 2]);\n});\n',
    );
    await writeFixtureFile(
      "rn-sorted.ts",
      "export const sorted = [2, 1].toSorted((a, b) => a - b);\n",
    );

    await useFragments(
      ["baseToolingConfig", "cloudflareWorkerRuntimeConfig"],
      '{ lint: { overrides: [{ files: ["web/**"], ...reactWebLint }] } }',
      ["reactWebLint"],
    );

    expect(lint("web/client-fetch.ts")).toStrictEqual({ output: "", status: 0 });
    const workerFetchResult = lint("worker-fetch.ts");
    expect(workerFetchResult.status).toBe(1);
    expect(workerFetchResult.output).toContain("kasoa(fetch-timeout)");

    await useFragments([
      "baseToolingConfig",
      "reactCoreConfig",
      "reactNativeRuntimeConfig",
      "nodeTestLintConfig",
    ]);

    expect(lint("node-sorted.test.ts")).toStrictEqual({ output: "", status: 0 });
    const rnSortedResult = lint("rn-sorted.ts");
    expect(rnSortedResult.status).toBe(1);
    expect(rnSortedResult.output).toContain("'toSorted' is restricted from being used.");
  });
});
