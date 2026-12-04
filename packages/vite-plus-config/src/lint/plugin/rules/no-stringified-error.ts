import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { catchBindingName, unwrapExpression } from "../catch-binding.ts";
import { isConsumedOnlyByErrorTextMatch, isSingleErrorTemplateLiteral } from "../error-text.ts";
import { keyName } from "../key-name.ts";

function containsStringOperand(node: ESTree.Node): boolean {
  const unwrapped = unwrapExpression(node);
  if (
    (unwrapped.type === "Literal" && typeof unwrapped.value === "string") ||
    unwrapped.type === "TemplateLiteral"
  ) {
    return true;
  }
  if (unwrapped.type === "BinaryExpression" && unwrapped.operator === "+") {
    return containsStringOperand(unwrapped.left) || containsStringOperand(unwrapped.right);
  }
  return false;
}

function isInstanceofErrorCheck(context: Context, expr: ESTree.Node, bindingName: string): boolean {
  const unwrapped = unwrapExpression(expr);
  return (
    unwrapped.type === "BinaryExpression" &&
    unwrapped.operator === "instanceof" &&
    unwrapped.right.type === "Identifier" &&
    unwrapped.right.name === "Error" &&
    catchBindingName(context, unwrapped.left) === bindingName
  );
}

/** Whether `node` sits in the guaranteed non-`Error` branch of `err instanceof Error ? ... : String(err)`. */
function isNonErrorFallback(context: Context, node: ESTree.Node, bindingName: string): boolean {
  let current: ESTree.Node = node;
  while (current.parent !== null) {
    const parent: ESTree.Node = current.parent;
    if (parent.type === "ConditionalExpression") {
      const test = unwrapExpression(parent.test);
      if (parent.alternate === current && isInstanceofErrorCheck(context, test, bindingName)) {
        return true;
      }
      if (
        parent.consequent === current &&
        test.type === "UnaryExpression" &&
        test.operator === "!" &&
        isInstanceofErrorCheck(context, test.argument, bindingName)
      ) {
        return true;
      }
    }
    current = parent;
  }
  return false;
}

// Stringifying a caught error (`String(error)`, `${error}`, `error.toString()`) drops `.cause`
// and with Drizzle can print bound SQL parameters (tokens, emails) into logs.
export const noStringifiedError: Rule = defineRule({
  meta: {
    messages: {
      stringified:
        "Don't stringify `{{name}}`: stringifying an error drops `.cause` and can leak bound SQL parameters. Pass the error object to a structured logger or inspect typed properties instead.",
    },
  },
  create(context) {
    const reportIfUnsafe = (node: ESTree.Node, name: string | undefined) => {
      if (name !== undefined && !isNonErrorFallback(context, node, name)) {
        context.report({ node, messageId: "stringified", data: { name } });
      }
    };

    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === "Identifier" && callee.name === "String") {
          const [firstArg] = node.arguments;
          if (!isConsumedOnlyByErrorTextMatch(context, node)) {
            reportIfUnsafe(
              node,
              firstArg === undefined ? undefined : catchBindingName(context, firstArg),
            );
          }
          return;
        }
        if (
          callee.type === "MemberExpression" &&
          keyName(callee.property, callee.computed) === "toString" &&
          !isConsumedOnlyByErrorTextMatch(context, node)
        ) {
          reportIfUnsafe(node, catchBindingName(context, callee.object));
        }
      },
      TemplateLiteral(node) {
        if (
          isSingleErrorTemplateLiteral(context, node) &&
          isConsumedOnlyByErrorTextMatch(context, node)
        ) {
          return;
        }
        for (const expression of node.expressions) {
          reportIfUnsafe(expression, catchBindingName(context, expression));
        }
      },
      BinaryExpression(node) {
        if (node.operator !== "+") return;
        if (containsStringOperand(node.right)) {
          reportIfUnsafe(node, catchBindingName(context, node.left));
          return;
        }
        if (containsStringOperand(node.left)) {
          reportIfUnsafe(node, catchBindingName(context, node.right));
        }
      },
      AssignmentExpression(node) {
        if (node.operator === "+=") {
          reportIfUnsafe(node, catchBindingName(context, node.right));
        }
      },
    };
  },
});
