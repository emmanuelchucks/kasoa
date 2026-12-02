import type { Context, ESTree } from "vite-plus/lint/plugins";
import { keyName } from "./key-name.ts";

function isRejectionHandler(fn: ESTree.Node): boolean {
  const { parent } = fn;
  if (parent?.type !== "CallExpression") return false;
  if (parent.callee.type !== "MemberExpression") return false;
  const method = keyName(parent.callee.property, parent.callee.computed);
  if (method === "catch") return parent.arguments[0] === fn;
  if (method === "then") return parent.arguments[1] === fn;
  return false;
}

/** Unwraps TypeScript assertions and parentheses around an expression. */
export function unwrapExpression(node: ESTree.Node): ESTree.Node {
  let current = node;
  while (
    current.type === "TSAsExpression" ||
    current.type === "TSTypeAssertion" ||
    current.type === "TSNonNullExpression" ||
    current.type === "TSSatisfiesExpression" ||
    current.type === "ParenthesizedExpression"
  ) {
    current = current.expression;
  }
  return current;
}

function isRejectionParam(definition: {
  readonly node: ESTree.Node;
  readonly name: ESTree.Node;
}): boolean {
  const fn = definition.node;
  return (
    (fn.type === "ArrowFunctionExpression" || fn.type === "FunctionExpression") &&
    fn.params[0] === definition.name &&
    isRejectionHandler(fn)
  );
}

function isConstAliasInit(node: ESTree.Node): ESTree.Node | undefined {
  if (
    node.type === "VariableDeclarator" &&
    node.id.type === "Identifier" &&
    node.parent.type === "VariableDeclaration" &&
    node.parent.kind === "const" &&
    node.init !== null
  ) {
    return node.init;
  }
  return undefined;
}

type ResolvedVariable = ReturnType<
  Context["sourceCode"]["getScope"]
>["references"][number]["resolved"];

/** Finds the resolved variable for an identifier across its scope chain (needed for `switch` discriminants and other scope boundaries). */
export function resolveIdentifier(context: Context, identifier: ESTree.Node): ResolvedVariable {
  for (
    let scope: ReturnType<typeof context.sourceCode.getScope> | null =
      context.sourceCode.getScope(identifier);
    scope !== null;
    scope = scope.upper
  ) {
    const reference = scope.references.find((entry) => entry.identifier === identifier);
    if (reference !== undefined) return reference.resolved;
  }
  return null;
}

/**
 * The binding's name when `node` (unwrapping casts/parentheses and `const` aliases) refers to
 * a `catch (e)` binding or a promise rejection parameter.
 */
export function catchBindingName(
  context: Context,
  node: ESTree.Node,
  seen?: Set<ESTree.Node>,
): string | undefined {
  const visited = seen ?? new Set<ESTree.Node>();
  const unwrapped = unwrapExpression(node);
  if (unwrapped.type !== "Identifier" || visited.has(unwrapped)) return undefined;
  visited.add(unwrapped);

  const variable = resolveIdentifier(context, unwrapped);
  if (variable === null) return undefined;

  for (const definition of variable.defs) {
    if (definition.type === "CatchClause") return unwrapped.name;
    if (definition.type === "Parameter" && isRejectionParam(definition)) return unwrapped.name;
    if (definition.type === "Variable") {
      const init = isConstAliasInit(definition.node);
      if (init !== undefined && catchBindingName(context, init, visited) !== undefined) {
        return unwrapped.name;
      }
    }
  }
  return undefined;
}
