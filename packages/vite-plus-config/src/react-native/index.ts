import type { Plugin, UserWorkspaceConfig } from "vite-plus";
import type { VitestNativeOptions } from "vitest-native";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import process from "node:process";
import { reactNative } from "vitest-native";
import type { ConfigFragment, PluginInput } from "../compose.ts";

export type { VitestNativeOptions } from "vitest-native";

export interface ReactCompilerPluginOptions {
  /** Matcher for files compiled by the React Compiler (default: `.ts`/`.tsx` files). */
  readonly include?: RegExp | ((id: string) => boolean);
  /** Matcher for files skipped by the React Compiler (default: `node_modules` and test files). */
  readonly exclude?: RegExp | ((id: string) => boolean);
  /** Directory used to resolve `@babel/core` and `babel-plugin-react-compiler` (default: `process.cwd()`). */
  readonly cwd?: string;
  /** React major version target passed to `babel-plugin-react-compiler` (default: `"19"`). */
  readonly target?: "17" | "18" | "19";
  /** Extra options merged into `babel-plugin-react-compiler`'s options. */
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
}

export interface ReactNativeTestProjectOptions {
  /** Project root directory (for example, `".."` when the config file lives in `testing/`). */
  readonly root?: string;
  /** Vitest project name (default: `"native"`). */
  readonly name?: string;
  /** Options passed straight through to `vitest-native`'s `reactNative()`. */
  readonly reactNative?: VitestNativeOptions;
  /**
   * Run matched app code through the React Compiler during Vitest runs (default: false).
   * Pass `true` for defaults or a `ReactCompilerPluginOptions` object.
   */
  readonly reactCompiler?: boolean | ReactCompilerPluginOptions;
  /**
   * Prepend `"vitest-native/jest-compat/setup"` to `test.setupFiles` for libraries
   * such as Expo Router's testing utilities that reference `jest` (default: false).
   */
  readonly jestCompat?: boolean;
  /** Additional Vite plugins appended after `reactNative()`. */
  readonly plugins?: readonly PluginInput[];
  /** Vitest `test` options merged into the standalone project config. */
  readonly test?: NonNullable<ConfigFragment["test"]>;
}

interface BabelSourceMap {
  readonly version: number;
  readonly sources: string[];
  readonly names: string[];
  readonly mappings: string;
  readonly file?: string;
  readonly sourceRoot?: string;
  readonly sourcesContent?: string[];
}

interface BabelTransformResult {
  readonly code?: string | null;
  readonly map?: BabelSourceMap | null;
}

interface BabelModule {
  readonly transformAsync: (
    code: string,
    options: Record<string, unknown>,
  ) => Promise<BabelTransformResult | null>;
}

const DEFAULT_INCLUDE = /\.tsx?$/u;
const DEFAULT_EXCLUDE = /(?:^|\/)node_modules\/|\.(?:test|spec)\.tsx?$/u;
const JEST_COMPAT_SETUP = "vitest-native/jest-compat/setup";

function isBabelModule(value: unknown): value is BabelModule {
  return (
    typeof value === "object" &&
    value !== null &&
    "transformAsync" in value &&
    typeof value.transformAsync === "function"
  );
}

function matches(matcher: RegExp | ((id: string) => boolean), value: string): boolean {
  return typeof matcher === "function" ? matcher(value) : matcher.test(value);
}

function loadCompilerToolchain(cwd: string): { babel: BabelModule; pluginPath: string } {
  const requireFromCwd = createRequire(join(cwd, "package.json"));
  let babel: unknown;
  try {
    babel = requireFromCwd("@babel/core");
  } catch (error) {
    throw new Error(`createReactCompilerPlugin requires "@babel/core" installed under ${cwd}.`, {
      cause: error,
    });
  }
  if (!isBabelModule(babel)) {
    throw new Error(`Resolved "@babel/core" under ${cwd} does not export transformAsync.`);
  }
  let pluginPath: string;
  try {
    pluginPath = requireFromCwd.resolve("babel-plugin-react-compiler");
  } catch (error) {
    throw new Error(
      `createReactCompilerPlugin requires "babel-plugin-react-compiler" installed under ${cwd}.`,
      { cause: error },
    );
  }
  return { babel, pluginPath };
}

/**
 * Vite `pre` plugin that compiles React source files through `babel-plugin-react-compiler`
 * so Vitest tests render the same compiled output as production Metro builds.
 * Resolves `@babel/core` and `babel-plugin-react-compiler` lazily from `cwd`.
 */
export function createReactCompilerPlugin(options: ReactCompilerPluginOptions = {}): Plugin {
  const include = options.include ?? DEFAULT_INCLUDE;
  const exclude = options.exclude ?? DEFAULT_EXCLUDE;
  const target = options.target ?? "19";
  let cached: { babel: BabelModule; pluginPath: string } | undefined;

  return {
    name: "kasoa:react-compiler",
    enforce: "pre",
    async transform(code, id) {
      const cleanId = id.split("?")[0] ?? id;
      if (!matches(include, cleanId) || matches(exclude, cleanId)) return null;
      cached ??= loadCompilerToolchain(options.cwd ?? process.cwd());
      const compiled = await cached.babel.transformAsync(code, {
        filename: cleanId,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: ["jsx", "typescript"] },
        plugins: [
          [
            cached.pluginPath,
            {
              target,
              environment: { enableResetCacheOnSourceFileChanges: false },
              panicThreshold: "NONE",
              ...options.compilerOptions,
            },
          ],
        ],
      });
      const output = compiled?.code;
      if (typeof output !== "string") return null;
      return {
        code: output,
        map: compiled?.map ?? null,
      };
    },
  };
}

function normalizeSetupFiles(setupFiles: string | string[] | undefined): string[] {
  if (setupFiles === undefined) return [];
  return Array.isArray(setupFiles) ? [...setupFiles] : [setupFiles];
}

function toProjectPlugins(plugins: readonly PluginInput[]): UserWorkspaceConfig["plugins"] {
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- Vite 8's recursive PluginOption overflows TypeScript 7 across Vite/vitest-native plugin boundaries.
  return plugins as unknown as UserWorkspaceConfig["plugins"];
}

function resolveCompilerOptions(
  reactCompiler: true | ReactCompilerPluginOptions,
  root: string | undefined,
): ReactCompilerPluginOptions {
  if (reactCompiler !== true) return reactCompiler;
  return root === undefined ? {} : { cwd: resolve(root) };
}

/**
 * Returns a standalone Vitest project config powered by `vitest-native`.
 * Export it directly from a separate project file (for example `vitest.native.config.mts`)
 * referenced from `test.projects` in `vite.config.ts`, so Vite+'s root `defineConfig`
 * does not auto-inline `@testing-library/jest-dom` (`INLINE_BREAKS_OWNERSHIP`).
 */
export function createReactNativeTestProject(
  options: ReactNativeTestProjectOptions = {},
): UserWorkspaceConfig {
  const plugins: PluginInput[] = [];
  if (options.reactCompiler !== undefined && options.reactCompiler !== false) {
    plugins.push(
      createReactCompilerPlugin(resolveCompilerOptions(options.reactCompiler, options.root)),
    );
  }
  plugins.push(reactNative(options.reactNative), ...(options.plugins ?? []));

  const setupFiles = normalizeSetupFiles(options.test?.setupFiles);
  const allSetupFiles =
    options.jestCompat === true && !setupFiles.includes(JEST_COMPAT_SETUP)
      ? [JEST_COMPAT_SETUP, ...setupFiles]
      : setupFiles;

  const testConfig: NonNullable<UserWorkspaceConfig["test"]> = {
    name: options.name ?? "native",
    ...options.test,
    ...(allSetupFiles.length > 0 ? { setupFiles: allSetupFiles } : {}),
  };

  return {
    ...(options.root === undefined ? {} : { root: options.root }),
    plugins: toProjectPlugins(plugins),
    test: testConfig,
  };
}
