---
"@kasoa/vite-plus-config": minor
---

Relax noisy defaults, add Playwright test support, upstream universal Kasoa Oxlint rules, and add opt-in verification guards:

- Remove `no-await-in-loop` from `universalRules` and turn off `unicorn/require-post-message-target-origin`.
- Ban importing `vitest` and `vitest/*` in `universalRules` in favor of `vite-plus/test`.
- Add `playwrightTestLint` and `playwrightTestLintConfig` (Node + browser globals for `page.evaluate`, without Vitest rules).
- Add Oxlint plugin rules `kasoa/empty-catch-reason` (universal), `kasoa/compiled-render` (React), `kasoa/test-timeout` (Vitest), `kasoa/control-has-name` (React Native), `kasoa/whole-env` (Cloudflare Workers), and opt-in `kasoa/restricted-names`, and export `keyName` from `@kasoa/vite-plus-config/oxlint-plugin`.
- Remove Jest lint support (`reactNativeJestTestLint`, `REACT_NATIVE_JEST_TEST_FILES`, `REACT_NATIVE_JEST_SETUP_FILES`) in favor of Vitest across all React Native suites, and add the opt-in `@kasoa/vite-plus-config/react-native` subpath (`createReactNativeTestProject` for `vitest-native` and `createReactCompilerPlugin`, with `vitest-native` and `@babel/core` as optional peer dependencies).
- Add the opt-in `@kasoa/vite-plus-config/guards` subpath with `checkDisables` / `findDisablesInSource`, `mergeOverridesPerFile` / `mergeRestrictedImports` / `mergeRestrictedNames` / `appliesToScope` / `escapeGlob`, `checkRepoDocs` / `checkDocReferences` / `markdownAnchors` / `slugifyHeading`, and `checkReactCompiler` / `createReactCompilerLogger` / `collectReactCompilerSkips` (`@babel/core` optional peer dependency).
