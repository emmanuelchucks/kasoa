import type { ESTree, Rule } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";
import { attribute, importOf } from "../jsx.ts";

// A control a screen reader can't name is read as "button" or by its symbol. React Native gives an
// accessible view the `accessibilityLabel` it is given, and otherwise joins the labels of the views
// inside it (`RCTRecursiveAccessibilityLabel` on iOS; TalkBack reads the same text on Android).
// So a control with no text or label inside it needs its own `accessibilityLabel`.
// A bar button's title is its text: a child expression (`{label}`) supplies that title.
//
// From the other side: a React Native `View` that names itself (a label or a role) is a stop for
// screen readers only when `accessible` is set (UIKit maps `accessible` to `isAccessibilityElement`,
// and Android Fabric flattens non-accessible views).
const namingAttributes = ["accessibilityLabel", "aria-label"];
const viewAccessibilityAttributes = [
  "accessibilityLabel",
  "accessibilityRole",
  "aria-label",
  "role",
];
const barButtons = new Set(["Stack.Toolbar.Button", "Stack.Toolbar.MenuAction"]);

function nameOf(name: ESTree.JSXOpeningElement["name"]): string {
  if (name.type === "JSXIdentifier") return name.name;
  if (name.type === "JSXMemberExpression") return `${nameOf(name.object)}.${name.property.name}`;
  return "";
}

const isText = (name: string): boolean =>
  name === "Text" || name.endsWith(".Text") || name.endsWith(".Label");

function extraControlsOf(options: unknown): Set<string> {
  if (typeof options !== "object" || options === null || !("controls" in options)) {
    return new Set();
  }
  const { controls } = options;
  return Array.isArray(controls)
    ? new Set(controls.filter((each): each is string => typeof each === "string"))
    : new Set();
}

export const controlHasName: Rule = defineRule({
  meta: {
    defaultOptions: [{}],
    schema: [
      {
        type: "object",
        properties: {
          controls: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unnamed:
        "This control has no text inside it, so a screen reader can't name it: give it an accessibilityLabel.",
      notAStop:
        "This view names itself to screen readers but isn't accessible, so neither reader stops on it: make it accessible, or drop the label and role.",
    },
  },
  create(context) {
    const extraControls = extraControlsOf(context.options[0]);
    // The controls being read, innermost last: what is written inside one names it, a function's
    // body and a nested control included.
    const open: { opening: ESTree.JSXOpeningElement; named: boolean }[] = [];
    const nameInside = () => {
      for (const each of open) each.named = true;
    };
    return {
      JSXText(node) {
        if (node.value.trim() !== "") nameInside();
      },
      JSXOpeningElement(opening) {
        if (isText(nameOf(opening.name))) nameInside();
        if (namingAttributes.some((each) => attribute(opening, each) !== undefined)) nameInside();
      },
      JSXElement(node) {
        const opening = node.openingElement;
        const name = nameOf(opening.name);
        const origin = importOf(context, opening);
        const hasSpread = opening.attributes.some(({ type }) => type === "JSXSpreadAttribute");

        if (
          origin?.from === "react-native" &&
          origin.imported === "View" &&
          viewAccessibilityAttributes.some((each) => attribute(opening, each) !== undefined) &&
          attribute(opening, "accessible") === undefined &&
          !hasSpread
        ) {
          context.report({ node: opening, messageId: "notAStop" });
        }

        const isBarButton = barButtons.has(name);
        const isControl =
          extraControls.has(name) ||
          (origin?.from === "react-native" && origin.imported === "Pressable");
        if (!isBarButton && !isControl) return;

        // A spread carries its label in its type.
        const hidden = attribute(opening, "accessible")?.value;
        const notAnElement =
          hidden?.type === "JSXExpressionContainer" &&
          hidden.expression.type === "Literal" &&
          hidden.expression.value === false;
        const hasTitleExpression =
          isBarButton && node.children.some(({ type }) => type === "JSXExpressionContainer");
        open.push({ opening, named: hasSpread || notAnElement || hasTitleExpression });
      },
      "JSXElement:exit"(node) {
        const last = open.at(-1);
        if (last?.opening !== node.openingElement) return;
        open.pop();
        if (!last.named) context.report({ node: last.opening, messageId: "unnamed" });
      },
    };
  },
});
