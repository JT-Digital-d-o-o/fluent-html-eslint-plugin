import { Rule } from "eslint";
import { chainLinks, chainRoot } from "../chain";

/**
 * Form element factory functions whose `.setName()` should be replaced
 * by the type-safe `Form<T>(f => f.input(...))` binding.
 */
const FORM_FIELD_FUNCTIONS = new Set(["Input", "Textarea", "Select"]);

/** An upload is not a field of the typed body: `Input("file")`, or `.setType("file")` anywhere in the chain. */
function isFileInput(root: any): boolean {
  return (
    root.arguments[0]?.value === "file" ||
    chainLinks(root).some((link) => link.name === "setType" && link.call.arguments[0]?.value === "file")
  );
}

const rule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        'Prefer the typed Form<T> binding over .setName("literal") on form field elements for compile-time field name safety.',
      category: "Best Practices",
      recommended: true,
    },
    messages: {
      preferFormFor:
        'Avoid .setName("{{name}}") on {{element}}(). Use the Form<SchemaType>(f => …) binding for type-safe field names that catch typos at compile time.',
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    return {
      CallExpression(node: any) {
        // Match .setName(<literal>) calls
        if (
          node.callee.type !== "MemberExpression" ||
          node.callee.property.type !== "Identifier" ||
          node.callee.property.name !== "setName" ||
          node.arguments.length < 1
        ) {
          return;
        }

        const arg = node.arguments[0];
        if (arg.type !== "Literal" || typeof arg.value !== "string") {
          return;
        }

        // Walk the chain to find the root element factory call
        const root = chainRoot(node);
        if (root.type !== "CallExpression") return;

        const callee = root.callee;
        const elementName =
          callee.type === "Identifier"
            ? callee.name
            : callee.type === "MemberExpression" &&
                callee.property.type === "Identifier"
              ? callee.property.name
              : null;

        if (!elementName || !FORM_FIELD_FUNCTIONS.has(elementName)) {
          return;
        }

        if (elementName === "Input" && isFileInput(root)) return;

        context.report({
          node: node.callee.property,
          messageId: "preferFormFor",
          data: { name: arg.value, element: elementName },
        });
      },
    };
  },
};

export = rule;
