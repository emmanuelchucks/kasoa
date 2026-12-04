import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";
import { matchesGlob, posix } from "node:path";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

const mockMethods = new Set(["mock", "doMock"]);
const vitestNamespaces = new Set(["vi", "vitest"]);
const vitestPackages = new Set(["vite-plus/test", "vitest"]);

interface Options {
  readonly internal: readonly string[];
  readonly allow: readonly string[];
}

function stringList(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function parseOptions(raw: unknown): Options {
  if (typeof raw !== "object" || raw === null) {
    return { internal: [], allow: [] };
  }
  return {
    internal: "internal" in raw ? stringList(raw.internal) : [],
    allow: "allow" in raw ? stringList(raw.allow) : [],
  };
}

function staticString(node: ESTree.Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (node.type === "Literal") return typeof node.value === "string" ? node.value : undefined;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    const [quasi] = node.quasis;
    return quasi?.value.cooked ?? quasi?.value.raw;
  }
  return undefined;
}

function specifierOf(node: ESTree.Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (node.type === "ImportExpression") return staticString(node.source);
  return staticString(node);
}

function isVitestReceiver(context: Context, object: ESTree.Node): boolean {
  if (object.type !== "Identifier") return false;
  const variable = context.sourceCode
    .getScope(object)
    .references.find((reference) => reference.identifier === object)?.resolved;
  const importDef = variable?.defs.find(({ type }) => type === "ImportBinding");
  if (importDef?.parent?.type === "ImportDeclaration") {
    if (!vitestPackages.has(importDef.parent.source.value)) return false;
    if (importDef.node.type !== "ImportSpecifier") return false;
    const imported =
      importDef.node.imported.type === "Identifier"
        ? importDef.node.imported.name
        : importDef.node.imported.value;
    return vitestNamespaces.has(imported);
  }
  return vitestNamespaces.has(object.name);
}

function isNodeModulesSpecifier(specifier: string): boolean {
  const segments = posix.normalize(specifier).split("/");
  const index = segments.lastIndexOf("node_modules");
  return index !== -1 && index < segments.length - 1;
}

function isDefaultInternal(specifier: string): boolean {
  if (isNodeModulesSpecifier(specifier)) return false;
  return (
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../") ||
    specifier.startsWith("/") ||
    specifier.startsWith("#") ||
    specifier.startsWith("src/") ||
    specifier.startsWith("~/") ||
    specifier.startsWith("@/")
  );
}

function matchesAny(specifier: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => specifier === pattern || matchesGlob(specifier, pattern));
}

// React Native Vitest tests disable `vitest/no-restricted-vi-methods` so native modules can be
// stubbed, but mocking internal modules defeats black-box tests against real app code.
export const noInternalTestMocks: Rule = defineRule({
  meta: {
    defaultOptions: [{}],
    schema: [
      {
        type: "object",
        properties: {
          internal: { type: "array", items: { type: "string" } },
          allow: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      internal:
        "Don't mock internal module `{{specifier}}`. Test against the real module, inject the dependency, or mock only the external/native boundary.",
      dynamic:
        'Pass a static string or `import("...")` to `vi.mock`/`vi.doMock` so internal mocks cannot hide behind dynamic expressions.',
    },
  },
  create(context) {
    const { internal, allow } = parseOptions(context.options[0]);
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression") return;
        if (!isVitestReceiver(context, callee.object)) return;
        const method = keyName(callee.property, callee.computed);
        if (method === undefined || !mockMethods.has(method)) return;

        const [firstArg] = node.arguments;
        if (firstArg === undefined || firstArg.type === "SpreadElement") {
          context.report({ node, messageId: "dynamic" });
          return;
        }
        const specifier = specifierOf(firstArg);
        if (specifier === undefined) {
          context.report({ node: firstArg, messageId: "dynamic" });
          return;
        }
        if (matchesAny(specifier, allow)) return;
        if (isDefaultInternal(specifier) || matchesAny(specifier, internal)) {
          context.report({ node: firstArg, messageId: "internal", data: { specifier } });
        }
      },
    };
  },
});
