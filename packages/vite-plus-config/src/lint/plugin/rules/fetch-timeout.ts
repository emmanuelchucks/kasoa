import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

const globalReceivers = new Set(["globalThis", "self", "window"]);

function isGlobalIdentifier(context: Context, node: ESTree.Node): boolean {
  const variable = context.sourceCode
    .getScope(node)
    .references.find((reference) => reference.identifier === node)?.resolved;
  return variable === null || variable === undefined || variable.defs.length === 0;
}

function isGlobalFetch(context: Context, callee: ESTree.Node): boolean {
  if (callee.type === "Identifier") {
    return callee.name === "fetch" && isGlobalIdentifier(context, callee);
  }
  if (callee.type !== "MemberExpression") return false;
  if (keyName(callee.property, callee.computed) !== "fetch") return false;
  return (
    callee.object.type === "Identifier" &&
    globalReceivers.has(callee.object.name) &&
    isGlobalIdentifier(context, callee.object)
  );
}

function initHasSignal(init: ESTree.Node | undefined): boolean {
  if (init === undefined) return false;
  if (init.type !== "ObjectExpression") return true;
  return init.properties.some(
    (property) =>
      property.type === "SpreadElement" || keyName(property.key, property.computed) === "signal",
  );
}

function requestInputHasSignal(input: ESTree.Node | undefined): boolean {
  if (input?.type !== "NewExpression") return false;
  if (input.callee.type !== "Identifier" || input.callee.name !== "Request") return false;
  const [, requestInit] = input.arguments;
  return initHasSignal(requestInit);
}

// Outbound `fetch()` calls without a `signal` can hang a Worker or Node process indefinitely.
// Non-literal `init` objects and object spreads are skipped so shared request wrappers stay clean.
export const fetchTimeout: Rule = defineRule({
  meta: {
    messages: {
      missing:
        "Pass a `signal` to `fetch` (for example `AbortSignal.timeout(10_000)`) so an outbound request cannot hang indefinitely.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isGlobalFetch(context, node.callee)) return;
        if (node.arguments.some((argument) => argument.type === "SpreadElement")) return;
        const [input, init] = node.arguments;
        if (init === undefined) {
          if (!requestInputHasSignal(input)) {
            context.report({ node, messageId: "missing" });
          }
          return;
        }
        if (!initHasSignal(init)) {
          context.report({ node: init, messageId: "missing" });
        }
      },
    };
  },
});
