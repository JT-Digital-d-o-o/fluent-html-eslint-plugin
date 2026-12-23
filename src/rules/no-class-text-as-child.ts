import { Rule } from "eslint";
import { analyzeToken, isTailwindToken } from "../tailwind-token";

// Div("flex gap-4", P("Body")): a child string is text, so the classes show up on the page and style nothing.
// Flagged when the string comes first, other children follow, and it is two or more words that are all Tailwind
// classes. A lone string is left alone: Span("text-5xl font-bold") in a code sample is meant to be read.

// Elements that take text children. Code, Pre, Kbd and Samp are left out: showing class names is what they are for.
const TEXT_ELEMENTS = new Set([
  "Div", "Main", "Header", "Footer", "Section", "Article", "Nav", "Aside", "Figure", "Figcaption", "Address", "Hgroup",
  "Search", "P", "H1", "H2", "H3", "H4", "H5", "H6", "Span", "Blockquote", "Strong", "Em", "B", "I", "U", "S", "Mark",
  "Small", "Sub", "Sup", "Abbr", "Cite", "Q", "Ul", "Ol", "Li", "Dl", "Dt", "Dd", "Menu", "Table", "Thead", "Tbody",
  "Tfoot", "Tr", "Th", "Td", "Caption", "Button", "Label", "Fieldset", "Legend", "Output", "Details", "Summary",
  "Dialog", "A", "Time",
]);

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Tailwind class text passed to an element as a child: it renders as visible text and styles nothing",
      category: "Possible Errors",
      recommended: true,
    },
    messages: {
      classText:
        "\"{{text}}\" is a child here, so it shows on the page as text and styles nothing. Remove it from the children and add the styling to the element instead: {{chain}}.",
      classTextNoChain:
        "\"{{text}}\" is a child here, so it shows on the page as text and styles nothing. Remove it from the children and style the element with the typed styling methods.",
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    return {
      CallExpression(node: any) {
        if (node.callee.type !== "Identifier" || !TEXT_ELEMENTS.has(node.callee.name)) return;
        const child = node.arguments[0];
        if (node.arguments.length < 2 || child.type !== "Literal" || typeof child.value !== "string") return;
        const words: string[] = child.value.split(/\s+/).filter(Boolean);
        // "table block" is two class names and two words; a dash, a colon or a bracket is needed to tell.
        if (words.length < 2 || !words.some((w) => /[a-z][-:[]/.test(w))) return;
        const tokens = words.map(analyzeToken);
        if (!tokens.every(isTailwindToken)) return;
        const mapped = tokens.every((t) => t.fluentChain !== null);
        context.report({
          node: child,
          messageId: mapped ? "classText" : "classTextNoChain",
          data: { text: child.value, chain: tokens.map((t) => t.fluentChain).join("") },
        });
      },
    };
  },
};

export = rule;
