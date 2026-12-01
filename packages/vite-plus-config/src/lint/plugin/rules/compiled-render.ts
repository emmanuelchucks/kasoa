import type { ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

// The React Compiler, in `infer` mode, compiles only functions it recognises as components or
// hooks by their names, so a function written as an object's property (such as TanStack Form's
// `withForm({ render })`) is skipped silently even when it calls hooks and renders.
const hookName = /^use[A-Z0-9]/u;

function calleeName(callee: ESTree.Node): string | undefined {
  if (callee.type === "Identifier") return callee.name;
  return callee.type === "MemberExpression" ? keyName(callee.property, callee.computed) : undefined;
}

type Written = ESTree.Function | ESTree.ArrowFunctionExpression;

/** Whether `fn` is the value of a property in an object literal. */
const isPropertyValue = (fn: Written): boolean =>
  fn.parent.type === "Property" &&
  fn.parent.value === fn &&
  fn.parent.parent.type === "ObjectExpression";

const hasUseMemoDirective = ({ body }: Written): boolean =>
  body?.type === "BlockStatement" &&
  body.body.some((statement) => "directive" in statement && statement.directive === "use memo");

export const compiledRender: Rule = defineRule({
  meta: {
    messages: {
      skipped:
        "The React Compiler skips a function written as an object's property. Start it with \"use memo\" so it's compiled.",
    },
  },
  create(context) {
    // The functions being read, innermost last, each with whether it calls a hook itself.
    const open: { fn: Written; hooks: boolean }[] = [];
    const enter = (fn: Written) => {
      open.push({ fn, hooks: false });
    };
    const leave = () => {
      const left = open.pop();
      if (left?.hooks === true && isPropertyValue(left.fn) && !hasUseMemoDirective(left.fn)) {
        context.report({ node: left.fn, messageId: "skipped" });
      }
    };
    return {
      FunctionExpression: enter,
      ArrowFunctionExpression: enter,
      "FunctionExpression:exit": leave,
      "ArrowFunctionExpression:exit": leave,
      CallExpression(call) {
        const top = open.at(-1);
        if (top !== undefined && hookName.test(calleeName(call.callee) ?? "")) top.hooks = true;
      },
    };
  },
});
