# @kasoa/vite-plus-config

Strict, composable Vite+ configuration fragments. Requires Node.js 24.12+, Vite+ 1.4+ and TypeScript 7.

```bash
pnpm add -D @kasoa/vite-plus-config vite-plus typescript@^7
```

Each `*Config` export is a plain Vite+ config fragment, and each `*Lint` export is a plain Oxlint profile for `lint.overrides`. `composeConfig()` merges fragments left to right with Vite's `mergeConfig()` (arrays concatenate); call it once, in the final config.

## Node

```ts
import {
  baseToolingConfig,
  composeConfig,
  nodeRuntimeConfig,
  nodeTestLintConfig,
} from "@kasoa/vite-plus-config";

export default composeConfig(baseToolingConfig, nodeRuntimeConfig, nodeTestLintConfig);
```

## React web

```ts
import {
  baseToolingConfig,
  browserRuntimeConfig,
  composeConfig,
  nodeTestLintConfig,
  reactCoreConfig,
  reactDomConfig,
} from "@kasoa/vite-plus-config";

export default composeConfig(
  baseToolingConfig,
  browserRuntimeConfig,
  reactCoreConfig,
  reactDomConfig,
  nodeTestLintConfig,
);
```

Tests run in Node here. For DOM-emulated tests, compose `browserTestLintConfig` instead and set the matching Vitest environment.

For Playwright tests (Node plus browser globals for `page.evaluate`, core `eslint-plugin-playwright` anti-flake/correctness rules, and without Vitest rules), compose `playwrightTestLintConfig` when Playwright owns all `TEST_FILES`, or add `{ files: ["e2e/**"], ...playwrightTestLint }` after your Vitest fragment in a mixed repo.

The React fragments report React Compiler violations and unnecessary `useEffect` patterns (`react/no-deriving-state-in-effects` plus `eslint-plugin-react-you-might-not-need-an-effect`, excluding `no-event-handler`); they don't install or enable the compiler.

## React Native and Expo

```ts
import {
  baseToolingConfig,
  composeConfig,
  reactCoreConfig,
  reactNativeGeneratedConfig,
  reactNativeRuntimeConfig,
  reactNativeTestLintConfig,
} from "@kasoa/vite-plus-config";

export default composeConfig(
  baseToolingConfig,
  reactCoreConfig,
  reactNativeRuntimeConfig,
  reactNativeGeneratedConfig,
  reactNativeTestLintConfig,
);
```

- Tests run on Vitest and may mock external/native modules with `vi.mock`, by name, `import()`, or a path under `node_modules/`, because Node can't load native modules; internal modules (`./*`, `../*`, `/*`, `#*`, `src/*`, `~/*`, `@/*`, plus any configured `internal` globs) stay banned via `kasoa/no-internal-test-mocks`.
- For component tests against real React Native JS (`vitest-native`), install `vitest-native` and export `createReactNativeTestProject()` from a standalone project config referenced in `test.projects` (a separate file avoids Vite+'s `@testing-library/jest-dom` auto-inlining, which triggers `INLINE_BREAKS_OWNERSHIP`):

```ts
// vitest.native.config.mts
import { createReactNativeTestProject } from "@kasoa/vite-plus-config/react-native";

export default createReactNativeTestProject({
  reactCompiler: true,
  jestCompat: true,
  test: { include: ["**/*.test.tsx"] },
});
```

- `createReactCompilerPlugin()` is also exported from `@kasoa/vite-plus-config/react-native` for Vitest suites that compile React source without `vitest-native` (loads `@babel/core` and `babel-plugin-react-compiler` lazily from `cwd`).
- The runtime rules follow Hermes, so APIs it lacks (`toSorted()`, `Temporal`, some `Intl` formatters) are errors.
- Mapping data inside a `ScrollView` is an error unless the data is a module-level constant. To allow constants imported from your own modules, name them: `"kasoa/no-mapped-scrollview": ["error", { constantModules: ["/contracts$"] }]`.

## Workspaces

Vite+ applies the root lint config to the whole workspace, so give each package its runtime with a profile in a root override:

```ts
import {
  RUNTIME_OVERRIDE_EXCLUDE_FILES,
  TEST_FILES,
  baseToolingConfig,
  cloudflareWorkerGeneratedConfig,
  cloudflareWorkerLint,
  composeConfig,
  nodeTestLintConfig,
  reactNativeGeneratedConfig,
  reactNativeLint,
  reactNativeTestLint,
  workspaceRunConfig,
} from "@kasoa/vite-plus-config";

export default composeConfig(
  baseToolingConfig,
  reactNativeGeneratedConfig,
  cloudflareWorkerGeneratedConfig,
  nodeTestLintConfig,
  workspaceRunConfig,
  {
    lint: {
      overrides: [
        {
          files: ["apps/mobile/**"],
          excludeFiles: [...RUNTIME_OVERRIDE_EXCLUDE_FILES],
          ...reactNativeLint,
        },
        {
          files: TEST_FILES.map((pattern) => `apps/mobile/${pattern}`),
          ...reactNativeTestLint,
        },
        {
          files: ["apps/server/**"],
          excludeFiles: [...RUNTIME_OVERRIDE_EXCLUDE_FILES],
          ...cloudflareWorkerLint,
        },
      ],
    },
  },
);
```

- `RUNTIME_OVERRIDE_EXCLUDE_FILES` keeps tests and config files out of a runtime override, so they keep their own rules. Config and CommonJS files always get the Node profile.
- `reactNativeLint` and `reactWebLint` cover a whole app; the narrower `reactCoreLint`, `reactDomLint` and `reactNativeRuntimeLint` are there when one part of a package needs only some of it.
- The same override pattern works in a single package with mixed runtimes, for example `{ files: ["scripts/**"], ...nodeLint }` in a Worker.

## Libraries

```ts
import {
  baseToolingConfig,
  composeConfig,
  libraryPackConfig,
  nodeRuntimeConfig,
  nodeTestLintConfig,
} from "@kasoa/vite-plus-config";

export default composeConfig(
  baseToolingConfig,
  nodeRuntimeConfig,
  nodeTestLintConfig,
  libraryPackConfig,
  {
    pack: { entry: { "src/index": "./src/index.ts" } },
  },
);
```

For several pack entries, spread `libraryPackDefaults` into each one instead of composing `libraryPackConfig`.

## Cloudflare Workers tests

```bash
pnpm add -D @cloudflare/vitest-plugin@^1.5
```

```ts
import {
  baseToolingConfig,
  cloudflareWorkerGeneratedConfig,
  cloudflareWorkerRuntimeConfig,
  cloudflareWorkerTestLintConfig,
  composeConfig,
} from "@kasoa/vite-plus-config";
import { createCloudflareTestConfig } from "@kasoa/vite-plus-config/cloudflare-workers";

export default composeConfig(
  baseToolingConfig,
  cloudflareWorkerRuntimeConfig,
  cloudflareWorkerGeneratedConfig,
  cloudflareWorkerTestLintConfig,
  createCloudflareTestConfig(),
);
```

- `createCloudflareTestConfig()` takes the plugin's options. It reads `cloudflare.config.ts` when there is one (the `cf` CLI) and `wrangler.jsonc` otherwise; set `wrangler.configPath` to choose.
- With `cloudflare.config.ts`, the plugin renames the Worker under test, so a Durable Object binding that points back at the same Worker fails to start. Bind the class directly: `createCloudflareTestConfig({ miniflare: { durableObjects: { MY_OBJECT: "MyObject" } } })`.

## Kasoa rules

`baseToolingConfig` loads Kasoa's own Oxlint plugin (`@kasoa/vite-plus-config/oxlint-plugin`, which also exports `keyName` for local rules). Its rules, configured like any other rule:

| Rule                           | Where                       | What it requires                                                                                                                                                 |
| ------------------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kasoa/disable-reason`         | everywhere                  | every `oxlint-disable` or `eslint-disable` gives a reason after `--`, and a block `disable` has a matching `enable`                                              |
| `kasoa/empty-catch-reason`     | everywhere                  | an empty `.catch(() => {})` handler explains inside the handler why dropping the failure is harmless                                                             |
| `kasoa/no-error-text-matching` | everywhere                  | don't branch on caught error text (`error.message.includes`, `/.../.test(String(error))`); match typed errors or codes instead                                   |
| `kasoa/no-shadowed-globals`    | everywhere                  | no binding named after a language global such as `Symbol` or `Map`; browser and Node globals like `name` stay free                                               |
| `kasoa/no-stringified-error`   | everywhere                  | don't stringify caught errors (`String(error)`, `` `${error}` ``, `error.toString()`); log or inspect the error object directly                                  |
| `kasoa/fetch-timeout`          | Node and Cloudflare Workers | global `fetch()` passes a `signal` (such as `AbortSignal.timeout(...)`) so outbound requests cannot hang indefinitely                                            |
| `kasoa/compiled-render`        | React                       | a function written as an object property that calls hooks starts with `"use memo"` so React Compiler `infer` mode compiles it                                    |
| `kasoa/effects-in-hooks`       | React                       | `useEffect`, `useLayoutEffect` and `useInsertionEffect` only inside functions named `use…`                                                                       |
| `kasoa/control-has-name`       | React Native                | `Pressable` (plus any names in `{ controls }`) and toolbar buttons have text or a label; labeled `View`s set `accessible`                                        |
| `kasoa/legend-list-only`       | React Native                | lists of data use Legend List, not `FlatList`, `SectionList` or `VirtualizedList`                                                                                |
| `kasoa/no-mapped-scrollview`   | React Native                | no mapping data to elements inside a `ScrollView`                                                                                                                |
| `kasoa/no-dynamic-import`      | React Native, outside tests | static imports only                                                                                                                                              |
| `kasoa/whole-env`              | Cloudflare Workers          | Worker/Durable Object classes read `this.env` once into a narrowed bindings field instead of passing the whole `Env`                                             |
| `kasoa/test-timeout`           | Vitest tests                | test and hook timeouts stay at or above `{ least }` ms (default `5000`); raise `{ least }` to match a higher `testTimeout`                                       |
| `kasoa/no-internal-test-mocks` | React Native Vitest tests   | `vi.mock`/`vi.doMock` may stub external/native boundaries (including `node_modules/` paths), not internal/relative/alias paths (configure `{ internal, allow }`) |
| `kasoa/restricted-names`       | opt-in                      | bans configured object keys, member paths, JSX attributes, function calls (`unlessInside`/`withoutKey`), or `new` expressions                                    |

## Guards (`@kasoa/vite-plus-config/guards`)

Opt-in helpers for repository verification scripts (never imported by `baseToolingConfig`, no extra runtime dependencies):

- `checkDisables` / `findDisablesInSource`: verifies an exact allowlist for `oxlint-disable`, `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, `"use no memo"`, and `as unknown as`.
- `mergeOverridesPerFile`, `mergeRestrictedImports`, `mergeRestrictedNames`, `appliesToScope`, `escapeGlob`: merges scoped ownership bans per file so later Oxlint overrides don't replace earlier ones (`mergeRestrictedImports` preserves the `"vitest"` import ban).
- `checkRepoDocs` / `checkDocReferences` / `markdownAnchors` / `slugifyHeading`: validates relative Markdown links, `#heading` anchors, folder-qualified backticked repo paths (`folder/...`), optional `anchorPaths` and `pathReferenceFiles` for lint/guard messages, forbidden outside-repo prefixes, and doc file/line budgets.
- `checkRuleProbes` / `parseOxlintJsonDiagnostics` / `normalizeOxlintRuleCode`: writes throwaway probe files, runs `vp lint --format json`, verifies expected `fires` and `silent` rules, and cleans up temporary files and directories.
- `checkReactCompiler` / `createReactCompilerLogger` / `collectReactCompilerSkips`: fails on components or hooks skipped by the React Compiler (compiles via `babel-preset-expo` with a `metro` caller by default, loads `@babel/core` lazily from `cwd`, and accepts an optional `onFile({ file, code, ast })` hook to reuse the single Babel pass).

## Changing a rule

A rule in a later fragment replaces the preset's setting for that rule:

```ts
export default composeConfig(baseToolingConfig, nodeRuntimeConfig, {
  lint: { rules: { "max-params": ["error", { max: 4 }] } },
});
```

To adjust a single test rule (for example matching a 30 s Vitest `testTimeout`), add a later override:

```ts
import { TEST_FILES } from "@kasoa/vite-plus-config";

const testTimeoutOverride = {
  lint: {
    overrides: [
      { files: [...TEST_FILES], rules: { "kasoa/test-timeout": ["error", { least: 30_000 }] } },
    ],
  },
};
```

## Commit hooks

`baseToolingConfig` sets up `vp staged` to run `vp check --fix` on code and `vp fmt --write` on other files. Commit a `.vite-hooks/pre-commit` containing `vp staged`, then run `vp config --no-agent` to install the hook. Import Vitest APIs from `vite-plus/test`.

## License

MIT
