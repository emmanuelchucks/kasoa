# @kasoa/vite-plus-config

## 0.8.1

### Patch Changes

- a329834: Improve runtime isolation and address edge cases from rolling out `0.8.0`:

  - **Isolate runtime rules across overrides:** Every runtime profile (`nodeLint`, `browserLint`, `cloudflareWorkerLint`, `reactNativeRuntimeLint`, `reactWebLint`, `reactNativeLint`, and `*TestLint`) now resets other runtimes' rules before applying its own (mirroring `platformGlobalsOff`), preventing leaks like `kasoa/fetch-timeout` firing in browser overrides inside a Worker repo or Hermes `toSorted` firing in Node tests inside a React Native repo.
  - **`kasoa/no-internal-test-mocks`:** Treat relative or root-relative paths that resolve inside `node_modules/` (such as `../../../node_modules/react-native/...`) as external rather than internal.
  - **`kasoa/no-stringified-error` + `kasoa/no-error-text-matching`:** Unify both rules on one error-text matcher (including single-expression `` `${error}` `` template literals and match-only `const` bindings) so error-text branches report once via `kasoa/no-error-text-matching` without a duplicate `kasoa/no-stringified-error` diagnostic.
  - **`checkDocReferences` / `checkRepoDocs` (`./guards`):** Validate backticked paths only when folder-qualified (`folder/...`), matching `repoPrefixes` mode so external bare filenames (`RouterToolbarModule.swift:73-75`, `react-native.mjs:3608`) aren't mistaken for repo paths.
  - **`checkReactCompiler` (`./guards`):** Add an optional `onFile({ file, code, ast })` hook so callers can reuse the single Babel compile pass (for example, AST worklet checks).

## 0.8.0

### Minor Changes

- 63f67fe: Add agent anti-drift lint rules, bundled React/Playwright JS plugins (with zero added runtime dependencies or ESLint peers), self-teaching rule messages, and expanded guard helpers:

  ### Stricter default checks (may flag existing consumer code on upgrade)
  - Add `kasoa/no-internal-test-mocks` (default-on in `reactNativeTestLint`) to block mocking relative, root-relative (`/*`), subpath (`#*`), alias (`src/*`, `~/*`, `@/*`), or configured `internal` modules while allowing external/native boundary stubs.
  - Add `kasoa/fetch-timeout` (default-on in Node and Cloudflare Worker profiles, off in tests) requiring a `signal` on outbound global `fetch()` calls.
  - Add `kasoa/no-stringified-error` and `kasoa/no-error-text-matching` (default-on universal) to prevent losing `.cause`, leaking Drizzle bound parameters, or branching on raw error message strings.
  - Bundle `eslint-plugin-react-you-might-not-need-an-effect` (8 rules, excluding `no-event-handler`) plus native `react/no-deriving-state-in-effects` in React profiles, and bundle `eslint-plugin-playwright` core anti-flake/correctness rules in `playwrightTestLint`.

  ### Other changes
  - Extend `kasoa/restricted-names` with `call` (`unlessInside`, `withoutKey`, `arg`) and `new` (`noArgs`) bans.
  - Remove `unicorn/number-literal-case` (conflicted with `oxfmt`), remove `react/jsx-no-constructed-context-values` (React Compiler memoizes context values), and turn off `unicorn/consistent-function-scoping` in `playwrightTestLint` for `page.evaluate` closures.
  - Improve messages on `kasoa/effects-in-hooks`, `kasoa/whole-env`, `kasoa/no-dynamic-import`, `kasoa/disable-reason`, `kasoa/test-timeout`, and `Reflect.get`/`Reflect.apply`.
  - Extend `./guards` `checkDocReferences`/`checkRepoDocs` with `anchorPaths`, `pathReferenceFiles`, and trailing-slash directory anchors under `repoPrefixes`; add `checkRuleProbes`, `parseOxlintJsonDiagnostics`, and `normalizeOxlintRuleCode`.
  - Raise `engines.node` to `>=24.12.0` (matching `vitest-native`) and update workspace dependencies.

## 0.7.0

### Minor Changes

- 36e7035: Relax noisy defaults, add Playwright test support, upstream universal Kasoa Oxlint rules, and add opt-in verification guards:

  - Remove `no-await-in-loop` from `universalRules` and turn off `unicorn/require-post-message-target-origin`.
  - Ban importing `vitest` and `vitest/*` in `universalRules` in favor of `vite-plus/test`.
  - Add `playwrightTestLint` and `playwrightTestLintConfig` (Node + browser globals for `page.evaluate`, without Vitest rules).
  - Add Oxlint plugin rules `kasoa/empty-catch-reason` (universal), `kasoa/compiled-render` (React), `kasoa/test-timeout` (Vitest), `kasoa/control-has-name` (React Native), `kasoa/whole-env` (Cloudflare Workers), and opt-in `kasoa/restricted-names`, and export `keyName` from `@kasoa/vite-plus-config/oxlint-plugin`.
  - Remove Jest lint support (`reactNativeJestTestLint`, `REACT_NATIVE_JEST_TEST_FILES`, `REACT_NATIVE_JEST_SETUP_FILES`) in favor of Vitest across all React Native suites, and add the opt-in `@kasoa/vite-plus-config/react-native` subpath (`createReactNativeTestProject` for `vitest-native` and `createReactCompilerPlugin`, with `vitest-native` and `@babel/core` as optional peer dependencies).
  - Add the opt-in `@kasoa/vite-plus-config/guards` subpath with `checkDisables` / `findDisablesInSource`, `mergeOverridesPerFile` / `mergeRestrictedImports` / `mergeRestrictedNames` / `appliesToScope` / `escapeGlob`, `checkRepoDocs` / `checkDocReferences` / `markdownAnchors` / `slugifyHeading`, and `checkReactCompiler` / `createReactCompilerLogger` / `collectReactCompilerSkips` (`@babel/core` optional peer dependency).

## 0.6.2

### Patch Changes

- b070d6a: Pass `config: true` to `@cloudflare/vitest-plugin` when `cloudflare.config.ts` is present instead of the removed `experimental.newConfig` option, and require `@cloudflare/vitest-plugin` 1.5 or newer.

## 0.6.1

### Patch Changes

- 2c9ee7f: React Native Vitest tests may mock a module by name (`vi.mock("react-native", ...)`): `vitest/prefer-import-in-mock` is off there, because stand-ins for native modules rarely match their types.

## 0.6.0

### Minor Changes

- bcd2bd6: Add Kasoa's own Oxlint rules, loaded by `baseToolingConfig`: `kasoa/disable-reason` and `kasoa/no-shadowed-globals` everywhere, `kasoa/effects-in-hooks` in React, `kasoa/legend-list-only`, `kasoa/no-mapped-scrollview` and `kasoa/no-dynamic-import` in React Native. Requires Vite+ 1.4 or newer.

### Patch Changes

- f6c3c36: Allow `vi.mock` and `vi.doMock` in React Native Vitest tests. Node cannot load React Native or Expo native modules, so those tests need module mocks. Node, browser and Worker tests still reject them. The new `reactNativeTestLint` profile does the same in a workspace override, so a monorepo can allow mocks in its React Native app's tests only. `@cloudflare/vitest-plugin` is now required at 1.4 or newer, the first version that supports Vitest 5.

## 0.5.1

### Patch Changes

- b31f347: Reject `matchAll` in React Native code: Hermes leaves named groups out of its results, so `match.groups` is `undefined` on the phone while tests in Node pass.

## 0.5.0

### Minor Changes

- 2120c73: Remove three style rules that added friction without preventing defects: `promise/prefer-await-to-then`, `unicorn/no-await-expression-member`, and `typescript/explicit-module-boundary-types`.

  Support projects managed by the `cf` CLI: `createCloudflareTestConfig` reads `cloudflare.config.ts` when present (falling back to `wrangler.jsonc`), and generated `.cloudflare/` output is ignored. `wrangler` is no longer a peer dependency because `@cloudflare/vitest-plugin` bundles it.

  Reject more APIs that Hermes lacks in React Native code: `Intl.PluralRules`, `Intl.ListFormat`, `Intl.Segmenter`, `Intl.DisplayNames`, `Array.fromAsync`, `RegExp.escape` and `Temporal`.

  Accept Vite+ 1.x as a peer. Workers tests still need Vite+ 0.3 until `@cloudflare/vitest-plugin` supports Vitest 5.

## 0.4.1

### Patch Changes

- 0aa571f: Align the React Native lint profile with the bundled Hermes runtime by allowing safe copied-array sorting, retaining `toReversed`, and rejecting unsupported `toSorted` and `Intl.RelativeTimeFormat` calls.

## 0.4.0

### Minor Changes

- af1cc38: Require Vite+ 0.3 and align React Compiler lint diagnostics with Oxlint's native recommended rules.
- 0c40371: Strengthen universal linting against unsafe assertions and reflective access, restrict module replacement in test policy, and add disjoint Vitest and Jest scopes for React Native tests and setup files.

## 0.3.2

### Patch Changes

- 7f94193: Migrate Cloudflare Workers tests to `@cloudflare/vitest-plugin`, enable strict Publint and ESM-only ATTW pack checks, refine the reviewed lint policy, and format supported non-code files during staged checks.

## 0.3.1

### Patch Changes

- b4c3b11: Accept asynchronous and recursively nested Vite plugins in configuration fragments.

## 0.3.0

### Minor Changes

- 49b6551: Replace hierarchical preset factories with transparent Vite+ configuration fragments and correct runtime, test, and configuration-file boundaries.

  All fragments now come from the package root:

  - `base` → runtime-neutral `baseToolingConfig` plus the chosen runtime and test-lint fragments
  - `node` → base, `nodeRuntimeConfig`, and `nodeTestLintConfig`
  - `react` → base, `browserRuntimeConfig`, `reactCoreConfig`, `reactDomConfig`, and `nodeTestLintConfig`
  - `react-native` → base, `reactCoreConfig`, `reactNativeRuntimeConfig`, `reactNativeGeneratedConfig`, and `nodeTestLintConfig`
  - `library` → base, the chosen runtime and test fragments, and `libraryPackConfig`
  - `monorepo` → base and `workspaceRunConfig`, with package runtimes expressed as root lint overrides using complete profiles such as `reactWebLint` and `reactNativeLint`; `RUNTIME_OVERRIDE_EXCLUDE_FILES` preserves narrower config, CommonJS, and test boundaries

  The Cloudflare subpath now exports only `createCloudflareTestConfig()`. Compose it with the root Worker runtime, generated-output, and test-lint fragments. Pass former `config` contents as an ordinary final fragment, move `test` to that fragment's `test` field, and move `include` to `test.include`.

  Test discovery now uses Vite+/Vitest defaults. Consumers that require the former TypeScript-only scope can set `test.include` to `["**/*.{test,spec}.{ts,tsx,mts,cts}"]` in their final fragment.

  The Node profile no longer enables `node/callback-return`, which incorrectly reports modern promise code that accepts callbacks without delegating completion to them.

## 0.2.0

### Minor Changes

- 1503008: Add the React Native preset, require Vite+ 0.2.8, replace inherited style, pedantic, and performance categories with reviewed rules, and validate packed packages before release.

## 0.1.3

### Patch Changes

- 71d857b: Enable Oxlint's native React Compiler diagnostics in the React preset.

## 0.1.2

### Patch Changes

- bfcdc88: Make lint rule overrides replace configured rule values instead of concatenating rule tuples.

## 0.1.1

### Patch Changes

- 45dceb0: Document stable TypeScript 7 setup and replace the obsolete native preview dependency used during package development.

## 0.1.0

### Minor Changes

- 2094f2d: Make `cloudflare-workers` a test-only preset. This removes its `cloudflare` option and `@cloudflare/vite-plugin` dependency and requires Vite+ 0.2.1 or newer. Use Wrangler for backend Worker development and builds, and Vite+ for checks and workerd tests. Remove `@voidzero-dev/vite-plus-test` aliases or overrides and import test APIs from `vite-plus/test`.

## 0.0.18

### Patch Changes

- 41953c0: Ignore dependency/build output folders in the shared format and lint defaults so Vite+ checks do not crawl `node_modules` or generated bundles when a consumer has a sparse ignore file. The React preset now enables browser globals by default; React Native and Expo projects that want to reject DOM globals can override `lint.env.browser` to `false`.

## 0.0.17

### Patch Changes

- 1684a4e: Relax public plugin config input typing to avoid Vite 8 recursive plugin type comparisons.

## 0.0.16

### Patch Changes

- 258d695: Update Vite+/tooling dependencies and simplify Vite+ config helper types for Vite 8 compatibility.

## 0.0.15

### Patch Changes

- 739d8a8: Turn off the `typescript/prefer-readonly-parameter-types` lint rule in the shared lint preset.

## 0.0.14

### Patch Changes

- 5723d42: Turn off the `max-lines` and `import/max-dependencies` lint rules in the shared lint preset.

## 0.0.13

### Patch Changes

- 47b2c68: Refresh shared tooling dependencies and adapt Vite+ config helpers for stricter readonly parameter checks without changing the object-based config API.

  Tighten the Prettier peer range for the Tailwind plugin update and keep ESLint as a development-only dependency in the Prettier config package.

## 0.0.12

### Patch Changes

- 6dbe800: Fix preset composition so the React, Node, and Cloudflare Workers configs no longer duplicate inherited array settings and rule tuples.

## 0.0.11

### Patch Changes

- 093fa63: Remove the Cloudflare Worker `vitest` alias runtime assertion.

  The Worker preset still requires `vitest` to resolve to `@voidzero-dev/vite-plus-test`, but the package now leaves that as documented setup instead of enforcing it at runtime. This avoids false failures in monorepos where `process.cwd()` does not reliably identify the consumer package root.

## 0.0.10

### Patch Changes

- 1da3506: Simplify the public preset surface and tighten the Cloudflare Worker setup.
  - rename the `server` preset to `node`
  - remove the root package entrypoint and the `test/cloudflare-workers` public subpath
  - add a dedicated `cloudflare-workers` preset for Cloudflare Worker dev and test setup
  - require `vitest` to resolve to `@voidzero-dev/vite-plus-test` for Cloudflare Worker tests and fail early with a clear error when it does not

## 0.0.9

### Patch Changes

- Refactor the preset API to use subpath `createConfig(...)` factories as the single supported pattern.

  This release removes the old preset value exports such as `base`, `react`, `server`, `library`, and `monorepo`. Consumers should switch to the matching subpath factory instead, for example `@kasoa/vite-plus-config/react` with `createConfig(...)`.

  It also moves `pack.clean` into the shared library preset by default and keeps the Cloudflare Worker test helper available without reintroducing a second preset export style from the package root.

## 0.0.8

### Patch Changes

- Ignore migrations directories in the shared generated-file patterns for linting and formatting.

## 0.0.7

### Patch Changes

- Enforce explicit module boundary types in the shared lint preset and align the workspace on declaration-friendly exported public surfaces.

## 0.0.6

### Patch Changes

- Ignore common generated files like `worker-configuration.d.ts` and Drizzle output by default, and simplify the package internals so the shared configs are authored directly through Vite+.

## 0.0.5

### Patch Changes

- d52e8ce: Ignore common generated Cloudflare and Drizzle files in formatting and linting.

## 0.0.4

### Patch Changes

- f9011c1: Raise the shared `complexity` limit in the Vite+ preset from `10` to `20` to better fit real application components.

## 0.0.3

### Patch Changes

- 8cbc99a: Remove the `react-perf` plugin from the shared React presets to reduce noisy inline-prop findings in application code.

## 0.0.2

### Patch Changes

- 3a1d1dc: Add a new `@kasoa/vite-plus-config` package with strict Vite+ presets for base, React, server, library, monorepo, and optional Cloudflare Worker test wiring.

## 0.0.1

### Patch Changes

- Initial release with strict Vite+ presets for base, React, server, library, monorepo, and optional Cloudflare Worker test wiring.
