import type { Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { errorTextMatchTarget } from "../error-text.ts";

// Branching on error message text (`error.message.includes(...)`, `error.message === "..."`,
// `switch (error.message)`, `/foo/.test(String(error))`) is brittle across library/runtime
// upgrades and spreads ad-hoc error parsing across callers.
export const noErrorTextMatching: Rule = defineRule({
  meta: {
    messages: {
      textMatch:
        "Don't branch on error text: check `instanceof`, error codes, or typed properties instead (or isolate raw message parsing in a dedicated error adapter).",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (errorTextMatchTarget(context, node) !== undefined) {
          context.report({ node, messageId: "textMatch" });
        }
      },
      BinaryExpression(node) {
        if (errorTextMatchTarget(context, node) !== undefined) {
          context.report({ node, messageId: "textMatch" });
        }
      },
      SwitchStatement(node) {
        const target = errorTextMatchTarget(context, node);
        if (target !== undefined) {
          context.report({ node: target, messageId: "textMatch" });
        }
      },
    };
  },
});
