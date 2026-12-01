import type { ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

/** A handler that does nothing with the failure: `() => {}`, `() => undefined`, `function () {}`. */
function doesNothing(handler: ESTree.Node | undefined): boolean {
  if (handler?.type !== "ArrowFunctionExpression" && handler?.type !== "FunctionExpression") {
    return false;
  }
  const { body } = handler;
  if (body === null) return false;
  if (body.type === "BlockStatement") return body.body.length === 0;
  return (
    (body.type === "Identifier" && body.name === "undefined") ||
    (body.type === "UnaryExpression" && body.operator === "void")
  );
}

// A promise's failure dropped without a word reads the same whether it's harmless or a bug, so a
// handler that does nothing says inside it why losing the failure costs nothing.
export const emptyCatchReason: Rule = defineRule({
  meta: {
    messages: {
      reason:
        "Say inside the handler why this failure is harmless (`.catch(() => {\n  // why\n})`), or let it reach someone.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression") return;
        if (keyName(callee.property, callee.computed) !== "catch") return;
        const [handler] = node.arguments;
        if (handler === undefined || !doesNothing(handler)) return;
        const explained = context.sourceCode
          .getAllComments()
          .some((comment) => comment.start >= handler.start && comment.end <= handler.end);
        if (!explained) context.report({ node: handler, messageId: "reason" });
      },
    };
  },
});
