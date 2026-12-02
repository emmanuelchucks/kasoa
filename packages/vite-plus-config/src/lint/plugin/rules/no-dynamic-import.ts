import type { Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

// Metro's native builds and Wrangler put every module in one bundle, so a dynamic import splits
// nothing there, and it hides what's imported from the import rules.
export const noDynamicImport: Rule = defineRule({
  meta: {
    messages: {
      dynamic:
        "Metro and Wrangler bundle modules together, so dynamic `import()` doesn't split bundles and hides imports from lint rules. Use a top-level static `import` or pass the dependency in.",
    },
  },
  create(context) {
    return {
      ImportExpression(node) {
        context.report({ node, messageId: "dynamic" });
      },
    };
  },
});
