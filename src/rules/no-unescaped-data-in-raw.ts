import { Rule } from "eslint";
import { createDataFinder } from "../unescaped-data";

// Raw() skips escaping, so markup built in a string has to escape its own values. The rule reports a value
// interpolated into longer markup. `Raw(article.html)`, a value passed whole, is left alone: a sanitized column, an
// icon constant and hostile input all look the same there.

const PASS_THROUGH = new Set([
  "trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "toLocaleLowerCase", "toLocaleUpperCase",
  "slice", "substring", "substr",
]);

const NOT_TEXT = new Set([
  "html", "svg", "icon", "markup", "path", "class", "classes", "css", "style", "styles", "script",
  "id", "length", "x", "y", "width", "height",
]);

const URL_ATTRIBUTE = /\s(?:href|src|action|formaction|poster|cite|data)\s*=\s*["']$/i;
const HANDLER_ATTRIBUTE = /\s(?:on[a-z]+|hx-on[\w:.-]*)\s*=\s*(?:"[^"]*|'[^']*)$/i;

function isInside(tag: string, before: string): boolean {
  const text = before.toLowerCase();
  return text.lastIndexOf(`<${tag}`) > text.lastIndexOf(`</${tag}`);
}

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow run-time values interpolated unescaped into Raw() markup: Raw() skips escaping, so HTML in the value becomes part of the page",
      category: "Possible Errors",
      recommended: true,
    },
    messages: {
      unescaped:
        "'{{value}}' goes into this Raw() markup unescaped, so any HTML in it becomes part of the page. Build the markup from elements, which escape their text; if it has to stay a string and '{{value}}' is plain text, wrap it in escapeHtml() from fluent-html.",
      url:
        "'{{value}}' goes into a URL attribute of this Raw() markup unescaped, so it can end the attribute or be a javascript: URL. Build the tag from its element, whose URL setter checks it; if it has to stay a string, write escapeHtml(sanitizeUrl(…)) around the value, both from fluent-html.",
      code:
        "'{{value}}' goes into JavaScript in this Raw() markup, where escapeHtml() does not protect it. Put the value in a data attribute of an element (.setDataAttrs({ … })) and read it from that element's dataset in the script.",
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    let find: ReturnType<typeof createDataFinder> | null = null;
    const reported = new Set<any>();

    return {
      CallExpression(node: any) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "Raw" || node.arguments.length === 0) return;
        if (node.arguments[0].type === "Literal") return;
        find ??= createDataFinder(context.sourceCode, { passThrough: PASS_THROUGH, notText: NOT_TEXT });
        for (const { node: value, text, before } of find(node.arguments[0])) {
          if (reported.has(value) || isInside("style", before)) continue;
          reported.add(value);
          const messageId = isInside("script", before) || HANDLER_ATTRIBUTE.test(before)
            ? "code"
            : URL_ATTRIBUTE.test(before) ? "url" : "unescaped";
          context.report({ node: value, messageId, data: { value: text.length > 60 ? `${text.slice(0, 60)}…` : text } });
        }
      },
    };
  },
};

export = rule;
