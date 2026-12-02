import type { Context, ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { keyName } from "../key-name.ts";

const workerBasePackages = new Set(["cloudflare:workers", "agents", "agents/mcp"]);
const workerBaseNames = new Set([
  "Agent",
  "DurableObject",
  "McpAgent",
  "WorkerEntrypoint",
  "WorkflowEntrypoint",
]);

const isWholeEnv = (type: ESTree.Node | null | undefined): boolean =>
  type?.type === "TSTypeReference" &&
  ((type.typeName.type === "Identifier" && type.typeName.name === "Env") ||
    (type.typeName.type === "TSQualifiedName" && type.typeName.right.name === "Env"));

function isWorkerBaseClass(context: Context, superClass: ESTree.Expression): boolean {
  if (superClass.type !== "Identifier") return false;
  const variable = context.sourceCode
    .getScope(superClass)
    .references.find(({ identifier }) => identifier === superClass)?.resolved;
  const declaration = variable?.defs.find(({ type }) => type === "ImportBinding")?.parent;
  if (declaration?.type === "ImportDeclaration") {
    return workerBasePackages.has(declaration.source.value);
  }
  return workerBaseNames.has(superClass.name);
}

/** Whether a class receives the platform's whole `Env` rather than a narrowed binding type. */
function takesWholeEnv(context: Context, node: ESTree.Class): boolean {
  if (node.superClass === null) return false;
  const given = node.superTypeArguments?.params[0];
  if (given !== undefined) return isWholeEnv(given);
  return isWorkerBaseClass(context, node.superClass);
}

function inWholeEnvClass(context: Context, node: ESTree.Node): boolean {
  for (let at: ESTree.Node | null = node.parent; at !== null; at = at.parent) {
    if (at.type === "ClassDeclaration" || at.type === "ClassExpression") {
      return takesWholeEnv(context, at);
    }
  }
  return false;
}

const isThisEnv = (node: ESTree.MemberExpression): boolean =>
  (node.object.type === "ThisExpression" || node.object.type === "Super") &&
  keyName(node.property, node.computed) === "env";

// Durable Objects, WorkerEntrypoints, and Agents receive the whole `Env`, including bindings a
// class doesn't own. Reading `this.env` once into a field typed with only the bindings the class
// uses lets TypeScript guard the rest of the class and every helper it calls.
export const wholeEnv: Rule = defineRule({
  meta: {
    messages: {
      once: 'Read `this.env` once into a narrowed class field (for example `readonly #bindings: Pick<Env, "DB"> = this.env;`), then read from that field instead.',
      whole:
        'Type this field with only the bindings this class uses (for example `Pick<Env, "DB">`), not the whole `Env`.',
      constructor:
        "Pass `env` only to `super(ctx, env)`; read bindings through the class's narrowed bindings field (`readonly #bindings: Pick<Env, ...> = this.env;`).",
    },
  },
  create(context) {
    const checkThisEnv = (node: ESTree.MemberExpression) => {
      if (!isThisEnv(node) || !inWholeEnvClass(context, node)) return;
      const { parent } = node;
      if (parent.type !== "PropertyDefinition" || parent.value !== node) {
        context.report({ node, messageId: "once" });
      } else if (
        parent.typeAnnotation?.typeAnnotation === undefined ||
        isWholeEnv(parent.typeAnnotation.typeAnnotation)
      ) {
        context.report({ node: parent, messageId: "whole" });
      }
    };
    return {
      MemberExpression: checkThisEnv,
      ObjectPattern(node) {
        const fromThis =
          node.parent.type === "VariableDeclarator" && node.parent.init?.type === "ThisExpression";
        if (!fromThis || !inWholeEnvClass(context, node)) return;
        for (const property of node.properties) {
          if (property.type === "Property" && keyName(property.key, property.computed) === "env") {
            context.report({ node: property, messageId: "once" });
          }
        }
      },
      MethodDefinition(node) {
        if (node.kind !== "constructor" || !inWholeEnvClass(context, node)) return;
        const whole = new Set(
          node.value.params.flatMap((param) =>
            param.type === "Identifier" && isWholeEnv(param.typeAnnotation?.typeAnnotation)
              ? [param.name]
              : [],
          ),
        );
        const uses = context.sourceCode
          .getDeclaredVariables(node.value)
          .filter((variable) => whole.has(variable.name))
          .flatMap((variable) => variable.references);
        for (const { identifier } of uses) {
          const { parent } = identifier;
          if (parent.type !== "CallExpression" || parent.callee.type !== "Super") {
            context.report({ node: identifier, messageId: "constructor" });
          }
        }
      },
    };
  },
});
