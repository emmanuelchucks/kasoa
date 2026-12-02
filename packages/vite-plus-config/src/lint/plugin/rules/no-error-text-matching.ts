import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { catchBindingName, resolveIdentifier, unwrapExpression } from "../catch-binding.ts";
import { keyName } from "../key-name.ts";

const stringMatchMethods = new Set([
  "endsWith",
  "includes",
  "indexOf",
  "match",
  "search",
  "startsWith",
]);
const stringTransformMethods = new Set([
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
]);
const regexMatchMethods = new Set(["exec", "test"]);
const equalityOperators = new Set(["==", "!=", "===", "!=="]);

function isStringLiteralLike(node: ESTree.Node): boolean {
  const unwrapped = unwrapExpression(node);
  return (
    (unwrapped.type === "Literal" && typeof unwrapped.value === "string") ||
    unwrapped.type === "TemplateLiteral"
  );
}

function isErrorTextCall(
  context: Context,
  node: ESTree.CallExpression,
  seen: Set<ESTree.Node>,
): boolean {
  const { callee } = node;
  if (callee.type === "Identifier" && callee.name === "String") {
    const [firstArg] = node.arguments;
    return firstArg !== undefined && catchBindingName(context, firstArg) !== undefined;
  }
  if (callee.type !== "MemberExpression") return false;
  const method = keyName(callee.property, callee.computed);
  if (method === "toString" && catchBindingName(context, callee.object) !== undefined) return true;
  return (
    method !== undefined &&
    stringTransformMethods.has(method) &&
    isErrorTextExpression(context, callee.object, seen)
  );
}

function isDestructuredMessage(
  context: Context,
  identifier: ESTree.Node,
  declarator: ESTree.VariableDeclarator,
): boolean {
  if (declarator.id.type !== "ObjectPattern" || declarator.init === null) return false;
  if (catchBindingName(context, declarator.init) === undefined) return false;
  return declarator.id.properties.some(
    (property) =>
      property.type === "Property" &&
      keyName(property.key, property.computed) === "message" &&
      property.value === identifier,
  );
}

function isErrorTextConst(context: Context, node: ESTree.Node, seen: Set<ESTree.Node>): boolean {
  const variable = resolveIdentifier(context, node);
  const definition = variable?.defs[0];
  if (definition?.node.type !== "VariableDeclarator") return false;
  const declarator = definition.node;
  if (declarator.parent.type !== "VariableDeclaration" || declarator.parent.kind !== "const") {
    return false;
  }
  if (isDestructuredMessage(context, definition.name, declarator)) return true;
  return (
    declarator.id.type === "Identifier" && isErrorTextExpression(context, declarator.init, seen)
  );
}

function isErrorTextExpression(
  context: Context,
  node: ESTree.Node | null | undefined,
  seen = new Set<ESTree.Node>(),
): boolean {
  if (node === null || node === undefined) return false;
  const unwrapped = unwrapExpression(node);
  if (seen.has(unwrapped)) return false;
  seen.add(unwrapped);

  if (unwrapped.type === "ChainExpression") {
    return isErrorTextExpression(context, unwrapped.expression, seen);
  }
  if (unwrapped.type === "MemberExpression") {
    return (
      keyName(unwrapped.property, unwrapped.computed) === "message" &&
      catchBindingName(context, unwrapped.object) !== undefined
    );
  }
  if (unwrapped.type === "CallExpression") return isErrorTextCall(context, unwrapped, seen);
  if (unwrapped.type === "ConditionalExpression") {
    return (
      isErrorTextExpression(context, unwrapped.consequent, seen) ||
      isErrorTextExpression(context, unwrapped.alternate, seen)
    );
  }
  if (unwrapped.type === "LogicalExpression") {
    return (
      isErrorTextExpression(context, unwrapped.left, seen) ||
      isErrorTextExpression(context, unwrapped.right, seen)
    );
  }
  return unwrapped.type === "Identifier" && isErrorTextConst(context, unwrapped, seen);
}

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
        const { callee } = node;
        if (callee.type !== "MemberExpression") return;
        const method = keyName(callee.property, callee.computed);
        if (method === undefined) return;

        if (stringMatchMethods.has(method) && isErrorTextExpression(context, callee.object)) {
          context.report({ node, messageId: "textMatch" });
          return;
        }
        if (regexMatchMethods.has(method)) {
          const [firstArg] = node.arguments;
          if (firstArg !== undefined && isErrorTextExpression(context, firstArg)) {
            context.report({ node, messageId: "textMatch" });
          }
        }
      },
      BinaryExpression(node) {
        if (!equalityOperators.has(node.operator)) return;
        if (
          (isErrorTextExpression(context, node.left) && isStringLiteralLike(node.right)) ||
          (isErrorTextExpression(context, node.right) && isStringLiteralLike(node.left))
        ) {
          context.report({ node, messageId: "textMatch" });
        }
      },
      SwitchStatement(node) {
        if (isErrorTextExpression(context, node.discriminant)) {
          context.report({ node: node.discriminant, messageId: "textMatch" });
        }
      },
    };
  },
});
