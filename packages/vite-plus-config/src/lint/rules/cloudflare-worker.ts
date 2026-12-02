import type { LintRules } from "../types.ts";

export const cloudflareWorkerRules: LintRules = {
  "kasoa/fetch-timeout": "error",
  "kasoa/whole-env": "error",
};
