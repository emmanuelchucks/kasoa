import type { ESTree, Rule } from "vite-plus/lint/plugins";
import { matchesGlob, relative } from "node:path";
import { defineRule } from "vite-plus/lint/plugins";
import { importOf } from "../jsx.ts";
import { keyName } from "../key-name.ts";

/** One banned object key, member path, JSX attribute, call, or constructor expression. */
export type NameBan =
  | { readonly key: string | readonly string[]; readonly message: string }
  | { readonly member: string; readonly message: string }
  | {
      readonly attribute: string | readonly string[];
      readonly element?: string;
      /** Only on a DOM element (a lowercase tag), where the attribute is a DOM handler. */
      readonly onDom?: boolean;
      /** Packages whose components take the attribute as their own prop, not as a DOM handler. */
      readonly exceptFrom?: readonly string[];
      readonly message: string;
    }
  | {
      /** Function or method name(s) banned when invoked. */
      readonly call: string | readonly string[];
      /** Allow the call when nested inside a callback passed to one of these callee names. */
      readonly unlessInside?: string | readonly string[];
      /** Ban only when the options object at `arg` (default 0) omits this key. */
      readonly withoutKey?: string;
      /** Argument index holding the options object for `withoutKey` (default 0). */
      readonly arg?: number;
      readonly message: string;
    }
  | {
      /** Constructor name(s) banned in `new X(...)` expressions (for example `"Date"`). */
      readonly new: string | readonly string[];
      /** When true, ban only zero-argument constructor calls (for example `new Date()`). */
      readonly noArgs?: boolean;
      readonly message: string;
    };

export interface ScopedNameBanOption {
  readonly files: readonly string[];
  readonly excludeFiles?: readonly string[];
  readonly root?: string;
  readonly ban: NameBan;
}

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isNameOrNames = (value: unknown): value is string | readonly string[] =>
  typeof value === "string" || isStringArray(value);

function isNameBan(value: unknown): value is NameBan {
  if (typeof value !== "object" || value === null) return false;
  if (!("message" in value) || typeof value.message !== "string") return false;
  if ("key" in value) return isNameOrNames(value.key);
  if ("member" in value) return typeof value.member === "string";
  if ("attribute" in value) return isNameOrNames(value.attribute);
  if ("call" in value) return isNameOrNames(value.call);
  if ("new" in value) return isNameOrNames(value.new);
  return false;
}

function isScopedOption(value: unknown): value is ScopedNameBanOption {
  if (typeof value !== "object" || value === null) return false;
  if (!("files" in value) || !isStringArray(value.files)) return false;
  if (!("ban" in value) || !isNameBan(value.ban)) return false;
  if (
    "excludeFiles" in value &&
    value.excludeFiles !== undefined &&
    !isStringArray(value.excludeFiles)
  ) {
    return false;
  }
  return !("root" in value) || value.root === undefined || typeof value.root === "string";
}

const listed = (name: string | readonly string[]): readonly string[] =>
  typeof name === "string" ? [name] : name;

function appliesToFile(
  scope: { readonly files: readonly string[]; readonly excludeFiles?: readonly string[] },
  file: string,
): boolean {
  return (
    scope.files.some((glob) => matchesGlob(file, glob)) &&
    !(scope.excludeFiles ?? []).some((glob) => matchesGlob(file, glob))
  );
}

/** Whether an attribute ban reaches the element, which is imported from `from` if it is. */
function appliesToAttribute(
  ban: Extract<NameBan, { readonly attribute: unknown }>,
  element: string | undefined,
  from: string,
): boolean {
  if (ban.onDom === true) return /^[a-z]/u.test(element ?? "");
  if (ban.element !== undefined) return ban.element === element;
  return !(ban.exceptFrom ?? []).some((owner) => from === owner || from.startsWith(`${owner}/`));
}

/** A JSX element's dotted name (`Stack.Toolbar.Button`) as its parts. */
function jsxNamesOf(node: ESTree.JSXMemberExpression | ESTree.JSXIdentifier): string[] {
  if (node.type === "JSXIdentifier") return [node.name];
  return [...jsxNamesOf(node.object), node.property.name];
}

function memberNamesOf(node: ESTree.MemberExpression): string[] {
  const names: string[] = [];
  let at: ESTree.Node = node;
  while (at.type === "MemberExpression") {
    const name = keyName(at.property, at.computed);
    if (name === undefined) return names;
    names.unshift(name);
    at = at.object;
  }
  if (at.type === "Identifier") names.unshift(at.name);
  return names;
}

/** The name a call is made by: a function's (`createRoute`) or a method's (`client.prefetchQuery`). */
function calledName(callee: ESTree.Node): string | undefined {
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression") return keyName(callee.property, callee.computed);
  return undefined;
}

/** Whether `node` sits inside a callback passed to a call whose callee matches `owners`. */
function isInsideCallbackOf(node: ESTree.Node, owners: readonly string[]): boolean {
  let at: ESTree.Node | null = node.parent;
  let inFunction = false;
  while (at !== null) {
    if (at.type === "ArrowFunctionExpression" || at.type === "FunctionExpression") {
      inFunction = true;
    } else if (inFunction && at.type === "CallExpression") {
      const name = calledName(at.callee);
      if (name !== undefined && owners.includes(name)) return true;
    }
    at = at.parent;
  }
  return false;
}

function optionsHasKey(node: ESTree.Node | undefined, requiredKey: string): boolean {
  if (node === undefined) return false;
  if (node.type !== "ObjectExpression") return true;
  return node.properties.some(
    (property) =>
      property.type === "SpreadElement" || keyName(property.key, property.computed) === requiredKey,
  );
}

// Oxlint has no `no-restricted-syntax`, so banned object keys, member paths, JSX attributes,
// calls, and constructor expressions are passed here as plain data, either via per-file overrides
// or scoped `{ files, ban }` entries.
export const restrictedNames: Rule = defineRule({
  meta: {
    messages: { banned: "{{ name }}: {{ message }}" },
    schema: { type: "array", items: { type: "object" } },
  },
  create(context) {
    const bans = context.options.flatMap((option): NameBan[] => {
      if (isScopedOption(option)) {
        const file = relative(option.root ?? context.cwd, context.filename).replaceAll("\\", "/");
        return appliesToFile(option, file) ? [option.ban] : [];
      }
      return isNameBan(option) ? [option] : [];
    });
    if (bans.length === 0) return {};

    const keys = bans.flatMap((ban) =>
      "key" in ban ? [{ names: listed(ban.key), message: ban.message }] : [],
    );
    const members = bans.flatMap((ban) =>
      "member" in ban ? [{ path: ban.member.split("."), message: ban.message }] : [],
    );
    const attributes = bans.flatMap((ban) =>
      "attribute" in ban ? [{ ...ban, names: listed(ban.attribute) }] : [],
    );
    const calls = bans.flatMap((ban) =>
      "call" in ban
        ? [
            {
              names: listed(ban.call),
              unlessInside: ban.unlessInside === undefined ? [] : listed(ban.unlessInside),
              withoutKey: ban.withoutKey,
              arg: ban.arg ?? 0,
              message: ban.message,
            },
          ]
        : [],
    );
    const constructors = bans.flatMap((ban) =>
      "new" in ban
        ? [{ names: listed(ban.new), noArgs: ban.noArgs === true, message: ban.message }]
        : [],
    );

    const reportMembers = (node: ESTree.Node, names: readonly string[]) => {
      for (const { path, message } of members) {
        const tail = names.slice(-path.length);
        if (tail.length === path.length && tail.every((name, at) => name === path[at])) {
          context.report({ node, messageId: "banned", data: { name: path.join("."), message } });
        }
      }
    };

    return {
      Property(node) {
        if (node.parent.type !== "ObjectExpression") return;
        const name = keyName(node.key, node.computed);
        for (const ban of keys) {
          if (name !== undefined && ban.names.includes(name)) {
            context.report({ node, messageId: "banned", data: { name, message: ban.message } });
          }
        }
      },
      JSXAttribute(node) {
        const { name, parent } = node;
        if (name.type !== "JSXIdentifier" || parent.type !== "JSXOpeningElement") return;
        const element = parent.name.type === "JSXIdentifier" ? parent.name.name : undefined;
        const from = importOf(context, parent)?.from ?? "";
        for (const ban of attributes) {
          if (ban.names.includes(name.name) && appliesToAttribute(ban, element, from)) {
            const shown = ban.element === undefined ? name.name : `${ban.element} ${name.name}`;
            context.report({
              node,
              messageId: "banned",
              data: { name: shown, message: ban.message },
            });
          }
        }
      },
      ObjectPattern(node) {
        for (const property of node.properties) {
          if (property.type !== "Property") continue;
          const name = keyName(property.key, property.computed);
          for (const { path, message } of members) {
            if (path.length === 1 && path[0] === name) {
              context.report({ node: property, messageId: "banned", data: { name, message } });
            }
          }
        }
      },
      MemberExpression(node) {
        reportMembers(node, memberNamesOf(node));
      },
      JSXMemberExpression(node) {
        let name: ESTree.Node = node;
        while (name.parent.type === "JSXMemberExpression") name = name.parent;
        if (name.parent.type === "JSXClosingElement") return;
        reportMembers(node, jsxNamesOf(node));
      },
      CallExpression(node) {
        const name = calledName(node.callee);
        if (name === undefined) return;
        for (const ban of calls) {
          if (!ban.names.includes(name)) continue;
          if (ban.unlessInside.length > 0 && isInsideCallbackOf(node, ban.unlessInside)) continue;
          if (
            ban.withoutKey !== undefined &&
            optionsHasKey(node.arguments[ban.arg], ban.withoutKey)
          ) {
            continue;
          }
          context.report({ node, messageId: "banned", data: { name, message: ban.message } });
        }
      },
      NewExpression(node) {
        const name = calledName(node.callee);
        if (name === undefined) return;
        for (const ban of constructors) {
          if (!ban.names.includes(name)) continue;
          if (ban.noArgs && node.arguments.length > 0) continue;
          context.report({
            node,
            messageId: "banned",
            data: { name: `new ${name}`, message: ban.message },
          });
        }
      },
    };
  },
});
