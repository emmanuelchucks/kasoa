import type { LintRules } from "../types.ts";

export const playwrightRules: LintRules = {
  // E2E tests hit local preview/dev servers without requiring AbortSignal.timeout.
  "kasoa/fetch-timeout": "off",
  // React Native configs set this at the top level; Playwright tests run in Node.
  "kasoa/no-dynamic-import": "off",
  "max-nested-callbacks": [
    "error",
    {
      max: 4,
    },
  ],
  "playwright/missing-playwright-await": "error",
  "playwright/no-focused-test": "error",
  "playwright/no-force-option": "error",
  "playwright/no-networkidle": "error",
  "playwright/no-page-pause": "error",
  "playwright/no-standalone-expect": "error",
  "playwright/no-unused-locators": "error",
  "playwright/no-wait-for-selector": "error",
  "playwright/no-wait-for-timeout": "error",
  "playwright/prefer-web-first-assertions": "error",
  "playwright/valid-expect": "error",
  // `page.evaluate(...)` callbacks must be self-contained inside the browser context.
  "unicorn/consistent-function-scoping": "off",
};
