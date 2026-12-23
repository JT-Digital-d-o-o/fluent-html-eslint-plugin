import { Rule } from "eslint";
import { createDataFinder } from "../unescaped-data";

// Two ways an inline handler goes wrong through addAttribute: an on* attribute, which fluent-html refuses with a
// throw when the page is built, and an hx-on handler with a run-time value written into its code. A static hx-on
// handler is not reported: many have no .behavior() verb that does the same.

// .replace() counts as leaving the value dangerous: replacing the quote still lets a backslash through.
const PASS_THROUGH = new Set([
  "trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "slice", "substring", "substr", "replace", "replaceAll",
]);
const NOT_TEXT = new Set(["id", "length"]);

const ON_ATTRIBUTE = /^on[a-z]/i;
const HX_ON_ATTRIBUTE = /^(?:data-)?hx-on[:-]/i;

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow on* attributes (fluent-html throws on them) and run-time values written into the code of an hx-on handler",
      category: "Possible Errors",
      recommended: true,
    },
    messages: {
      onAttribute:
        "fluent-html throws on an '{{attr}}' attribute when it builds the page. Use a .behavior() verb, .setCommand() or .setPopovertarget() for a dialog or popover, or an htmx request; if none of them can do it, ask before adding a script.",
      dataInHandler:
        "'{{value}}' is written into the '{{attr}}' code and runs as JavaScript, and escaping its quotes does not make it safe. Put it in a data attribute (.setDataAttrs({ … })) and read it in the handler from this.dataset.",
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    let find: ReturnType<typeof createDataFinder> | null = null;

    return {
      CallExpression(node: any) {
        if (node.callee.type !== "MemberExpression" || node.callee.property.type !== "Identifier") return;
        if (node.callee.property.name !== "addAttribute") return;
        const [key, code] = node.arguments;
        if (key?.type !== "Literal" || typeof key.value !== "string") return;
        const attr: string = key.value;
        if (ON_ATTRIBUTE.test(attr)) {
          context.report({ node: key, messageId: "onAttribute", data: { attr } });
          return;
        }
        if (!HX_ON_ATTRIBUTE.test(attr) || !code || code.type === "Literal") return;
        find ??= createDataFinder(context.sourceCode, { passThrough: PASS_THROUGH, isNotText: (word) => NOT_TEXT.has(word) });
        for (const { node: value, text } of find(code)) {
          context.report({
            node: value,
            messageId: "dataInHandler",
            data: { attr, value: text.length > 60 ? `${text.slice(0, 60)}…` : text },
          });
        }
      },
    };
  },
};

export = rule;
