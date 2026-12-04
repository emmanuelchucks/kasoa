import type { Context, ESTree } from "vite-plus/lint/plugins";
import { catchBindingName, resolveIdentifier, unwrapExpression } from "./catch-binding.ts";
import { keyName } from "./key-name.ts";

const stringMatchMethods: ReadonlySet<string> = new Set([
  "endsWith",
  "includes",
  "indexOf",
  "match",
  "search",
  "startsWith",
]);
const stringTransformMethods: ReadonlySet<string> = new Set([
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
]);
const regexMatchMethods: ReadonlySet<string> = new Set(["exec", "test"]);
const equalityOperators: ReadonlySet<string> = new Set(["==", "!=", "===", "!=="]);

function isStringLiteralLike(node: ESTree.Node): boolean {
  const unwrapped = unwrapExpression(node);
  return (
    (unwrapped.type === "Literal" && typeof unwrapped.value === "string") ||
    unwrapped.type === "TemplateLiteral"
  );
}

/** Whether `node` is a single-interpolation template literal stringifying a caught error (`` `${error}` ``). */
export function isSingleErrorTemplateLiteral(context: Context, node: ESTree.Node): boolean {
  if (node.type !== "TemplateLiteral" || node.expressions.length !== 1) return false;
  const [leading, trailing] = node.quasis;
  const [expression] = node.expressions;
  if (
    leading === undefined ||
    trailing === undefined ||
    expression === undefined ||
    leading.value.raw !== "" ||
    trailing.value.raw !== ""
  ) {
    return false;
  }
  return catchBindingName(context, expression) !== undefined;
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

export function isErrorTextExpression(
  context: Context,
  node: ESTree.Node | null | undefined,
  seen: Set<ESTree.Node> = new Set<ESTree.Node>(),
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
  if (unwrapped.type === "TemplateLiteral") return isSingleErrorTemplateLiteral(context, unwrapped);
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

/**
 * Returns the matched error-text operand when `node` is a branching/matching site that
 * `kasoa/no-error-text-matching` reports, or `undefined` otherwise.
 */
export function errorTextMatchTarget(context: Context, node: ESTree.Node): ESTree.Node | undefined {
  if (node.type === "CallExpression") {
    const { callee } = node;
    if (callee.type !== "MemberExpression") return undefined;
    const method = keyName(callee.property, callee.computed);
    if (method === undefined) return undefined;
    if (stringMatchMethods.has(method) && isErrorTextExpression(context, callee.object)) {
      return callee.object;
    }
    if (regexMatchMethods.has(method)) {
      const [firstArg] = node.arguments;
      if (firstArg !== undefined && isErrorTextExpression(context, firstArg)) return firstArg;
    }
    return undefined;
  }

  if (node.type === "BinaryExpression") {
    if (!equalityOperators.has(node.operator)) return undefined;
    if (isErrorTextExpression(context, node.left) && isStringLiteralLike(node.right)) {
      return node.left;
    }
    if (isErrorTextExpression(context, node.right) && isStringLiteralLike(node.left)) {
      return node.right;
    }
    return undefined;
  }

  if (node.type === "SwitchStatement") {
    return isErrorTextExpression(context, node.discriminant) ? node.discriminant : undefined;
  }

  return undefined;
}

function isTransparentParent(parent: ESTree.Node, child: ESTree.Node): boolean {
  if (parent.type === "ChainExpression") return parent.expression === child;
  return unwrapExpression(parent) === unwrapExpression(child);
}

function isPassThroughBranch(parent: ESTree.Node, child: ESTree.Node): boolean {
  if (parent.type === "ConditionalExpression") {
    return parent.consequent === child || parent.alternate === child;
  }
  if (parent.type === "LogicalExpression") {
    return parent.left === child || parent.right === child;
  }
  return false;
}

function isConstBindingDeclarator(
  parent: ESTree.Node,
  child: ESTree.Node,
): parent is ESTree.VariableDeclarator {
  return (
    parent.type === "VariableDeclarator" &&
    parent.init === child &&
    parent.id.type === "Identifier" &&
    parent.parent.type === "VariableDeclaration" &&
    parent.parent.kind === "const"
  );
}

function areAllReadsErrorTextMatches(
  context: Context,
  declarator: ESTree.VariableDeclarator,
  seen: Set<ESTree.Node>,
): boolean {
  const [variable] = context.sourceCode.getDeclaredVariables(declarator);
  const reads = variable?.references.filter((reference) => reference.isRead()) ?? [];
  return (
    reads.length > 0 &&
    reads.every((reference) => isConsumedOnlyByErrorTextMatch(context, reference.identifier, seen))
  );
}

/**
 * Whether `node` (`String(error)`, `error.toString()`, or `` `${error}` ``) is consumed solely
 * by text-matching sites that `kasoa/no-error-text-matching` already reports.
 */
export function isConsumedOnlyByErrorTextMatch(
  context: Context,
  node: ESTree.Node,
  seen: Set<ESTree.Node> = new Set<ESTree.Node>(),
): boolean {
  if (seen.has(node)) return false;
  seen.add(node);

  let current: ESTree.Node = node;
  while (current.parent !== null) {
    const parent: ESTree.Node = current.parent;

    if (isTransparentParent(parent, current) || isPassThroughBranch(parent, current)) {
      current = parent;
      continue;
    }

    if (parent.type === "MemberExpression" && parent.object === current) {
      const call = parent.parent;
      if (call.type !== "CallExpression" || call.callee !== parent) return false;
      if (errorTextMatchTarget(context, call) === current) return true;
      const method = keyName(parent.property, parent.computed);
      if (method !== undefined && stringTransformMethods.has(method)) {
        current = call;
        continue;
      }
      return false;
    }

    if (isConstBindingDeclarator(parent, current)) {
      return areAllReadsErrorTextMatches(context, parent, seen);
    }

    return errorTextMatchTarget(context, parent) === current;
  }

  return false;
}
