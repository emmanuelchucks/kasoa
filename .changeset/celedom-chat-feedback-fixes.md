---
"@kasoa/vite-plus-config": patch
---

Improve runtime isolation and address edge cases from rolling out `0.8.0`:

- **Isolate runtime rules across overrides:** Every runtime profile (`nodeLint`, `browserLint`, `cloudflareWorkerLint`, `reactNativeRuntimeLint`, `reactWebLint`, `reactNativeLint`, and `*TestLint`) now resets other runtimes' rules before applying its own (mirroring `platformGlobalsOff`), preventing leaks like `kasoa/fetch-timeout` firing in browser overrides inside a Worker repo or Hermes `toSorted` firing in Node tests inside a React Native repo.
- **`kasoa/no-internal-test-mocks`:** Treat relative or root-relative paths that resolve inside `node_modules/` (such as `../../../node_modules/react-native/...`) as external rather than internal.
- **`kasoa/no-stringified-error` + `kasoa/no-error-text-matching`:** Unify both rules on one error-text matcher (including single-expression `` `${error}` `` template literals and match-only `const` bindings) so error-text branches report once via `kasoa/no-error-text-matching` without a duplicate `kasoa/no-stringified-error` diagnostic.
- **`checkDocReferences` / `checkRepoDocs` (`./guards`):** Validate backticked paths only when folder-qualified (`folder/...`), matching `repoPrefixes` mode so external bare filenames (`RouterToolbarModule.swift:73-75`, `react-native.mjs:3608`) aren't mistaken for repo paths.
- **`checkReactCompiler` (`./guards`):** Add an optional `onFile({ file, code, ast })` hook so callers can reuse the single Babel compile pass (for example, AST worklet checks).
