import type { Context, ESTree } from "vite-plus/lint/plugins";

export interface JsxImport {
  readonly from: string;
  readonly imported: string;
}

/** Where a JSX element's name was imported from, and under what name, if it was imported. */
export function importOf(
  context: Context,
  element: ESTree.JSXOpeningElement,
): JsxImport | undefined {
  const { name } = element;
  const variable =
    name.type === "JSXIdentifier"
      ? context.sourceCode
          .getScope(element)
          .references.find(({ identifier }) => identifier.start === name.start)?.resolved
      : undefined;
  const definition = variable?.defs.find(({ type }) => type === "ImportBinding");
  const { node, parent } = definition ?? {};
  let imported = "default";
  if (node?.type === "ImportSpecifier") {
    imported = node.imported.type === "Identifier" ? node.imported.name : node.imported.value;
  }
  return parent?.type === "ImportDeclaration" ? { from: parent.source.value, imported } : undefined;
}

/** The element's attribute of that name, written out (a spread doesn't count). */
export function attribute(
  element: ESTree.JSXOpeningElement,
  name: string,
): ESTree.JSXAttribute | undefined {
  return element.attributes.find(
    (each): each is ESTree.JSXAttribute =>
      each.type === "JSXAttribute" && each.name.type === "JSXIdentifier" && each.name.name === name,
  );
}
