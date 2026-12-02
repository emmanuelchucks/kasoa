import type { ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

const DEFAULT_LEAST_MS = 5000;
const runners = new Set([
  "it",
  "test",
  "describe",
  "suite",
  "beforeAll",
  "afterAll",
  "beforeEach",
  "afterEach",
]);

/** The name a call chain such as `it.for(cases)(…)` or `test.skip(…)` starts from. */
function rootName(node: ESTree.Node): string | undefined {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression") return rootName(node.object);
  return node.type === "CallExpression" ? rootName(node.callee) : undefined;
}

const isFunction = (node: ESTree.Node): boolean =>
  node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression";

// Vitest abandons a test or hook that runs past its timeout without stopping it
// (https://vitest.dev/api/#test-timeout): its body goes on into the next test and its
// `await using` never disposes. Tests and hooks may raise their timeout but never lower it below
// `least`.
export const testTimeout: Rule = defineRule({
  meta: {
    defaultOptions: [{ least: DEFAULT_LEAST_MS }],
    schema: [
      {
        type: "object",
        properties: { least: { type: "number" } },
        additionalProperties: false,
      },
    ],
    messages: {
      short:
        "A test's timeout must be at least {{least}} ms (shorter timeouts let Vitest abandon a running test without disposing `await using` resources). Leave it out, or raise it above the suite default.",
    },
  },
  create(context) {
    const [options] = context.options;
    const least =
      typeof options === "object" &&
      options !== null &&
      "least" in options &&
      typeof options.least === "number"
        ? options.least
        : DEFAULT_LEAST_MS;

    /** A number written here or in a `const`. */
    const valueOf = (
      node: ESTree.Node | undefined,
      seen = new Set<ESTree.Node>(),
    ): number | undefined => {
      if (node === undefined || seen.has(node)) return undefined;
      seen.add(node);
      if (node.type === "Literal") return typeof node.value === "number" ? node.value : undefined;
      if (node.type !== "Identifier") return undefined;
      const variable = context.sourceCode
        .getScope(node)
        .references.find(({ identifier }) => identifier === node)?.resolved;
      const definition = variable?.defs[0]?.node;
      return definition?.type === "VariableDeclarator" &&
        definition.parent.type === "VariableDeclaration" &&
        definition.parent.kind === "const"
        ? valueOf(definition.init ?? undefined, seen)
        : undefined;
    };

    const check = (node: ESTree.Node | undefined) => {
      const timeout =
        node?.type === "ObjectExpression"
          ? node.properties.find(
              (property) =>
                property.type === "Property" &&
                keyName(property.key, property.computed) === "timeout",
            )
          : node;
      const value = timeout?.type === "Property" ? timeout.value : timeout;
      const ms = valueOf(value);
      if (value !== undefined && ms !== undefined && ms < least) {
        context.report({ node: value, messageId: "short", data: { least: String(least) } });
      }
    };

    return {
      CallExpression(node) {
        if (!runners.has(rootName(node.callee) ?? "")) return;
        const body = node.arguments.findIndex((argument) => isFunction(argument));
        if (body === -1) return;
        check(node.arguments[body + 1]);
        if (body > 1) check(node.arguments[body - 1]);
      },
    };
  },
});
