---
"@kasoa/vite-plus-config": minor
---

Add agent anti-drift lint rules, bundled React/Playwright JS plugins (with zero added runtime dependencies or ESLint peers), self-teaching rule messages, and expanded guard helpers:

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
