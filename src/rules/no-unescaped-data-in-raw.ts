import { Rule } from "eslint";
import { createDataFinder } from "../unescaped-data";

// Raw() skips escaping, so markup built in a string has to escape its own values. The rule reports a value
// interpolated directly into longer markup. `Raw(article.html)`, a value passed whole, is left alone: a sanitized
// column, an icon constant and hostile input all look the same there.

const PASS_THROUGH = new Set([
  "trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "toLocaleLowerCase", "toLocaleUpperCase",
  "slice", "substring", "substr",
]);

// Names that say markup, a class or a number, and those that only say it inside a tag. In code no name is safe.
const NOT_TEXT = new Set([
  "svg", "icon", "markup", "class", "classes", "css", "style", "styles", "length", "x", "y", "width", "height",
]);
const NOT_TEXT_IN_TAG = new Set(["html", "path", "script", "id"]);

const URL_ATTRIBUTES = new Set(["href", "xlink:href", "src", "action", "formaction", "poster", "cite", "data"]);

type Position = "text" | "tag" | "url" | "code" | "json" | "srcdoc" | "attribute" | "style";

const JSON_SCRIPT = /^<script\b[^>]*\stype\s*=\s*["']?application\/(?:ld\+)?json\b/i;

const OPEN_TAG = /<[a-z](?:[^"'>]|"[^"]*"|'[^']*')*("[^"]*|'[^']*)?$/i;

function isInBody(tag: "script" | "style", before: string): boolean {
  const start = before.toLowerCase().lastIndexOf(`<${tag}`);
  if (start === -1) return false;
  const rest = before.slice(start);
  return !OPEN_TAG.test(rest) && !rest.toLowerCase().includes(`</${tag}`);
}

/** Where in the markup a value lands, read from the text before it. `tag` is inside a tag and outside quotes. */
function positionAfter(before: string): Position {
  if (isInBody("script", before)) {
    return JSON_SCRIPT.test(before.slice(before.toLowerCase().lastIndexOf("<script"))) ? "json" : "code";
  }
  if (isInBody("style", before)) return "style";
  const tag = OPEN_TAG.exec(before);
  if (!tag) return "text";
  const value = tag[1];
  if (value === undefined) return "tag";
  const name = (/([^\s=]+)\s*=\s*$/.exec(before.slice(0, before.length - value.length))?.[1] ?? "").toLowerCase();
  if (/^(?:on[a-z]|(?:data-)?hx-on[:-])/.test(name)) return "code";
  if (name === "srcdoc") return "srcdoc";
  return URL_ATTRIBUTES.has(name) && value.slice(1).trim() === "" ? "url" : "attribute";
}

const MESSAGE: Record<Exclude<Position, "style">, string> = {
  text: "unescaped",
  attribute: "unescaped",
  tag: "unquoted",
  url: "url",
  srcdoc: "srcdoc",
  code: "code",
  json: "json",
};

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow run-time values interpolated directly into Raw() markup without escaping. Catches direct interpolation only: no report does not mean the markup is safe",
      category: "Possible Errors",
      recommended: true,
    },
    messages: {
      unescaped:
        "'{{value}}' goes into this Raw() markup unescaped, so any HTML in it becomes part of the page. Build the markup from elements, which escape their text; if it has to stay a string and '{{value}}' is plain text, wrap it in escapeHtml() from fluent-html, which is enough in text or a quoted attribute. If it is part of a plain-text string that is also used outside Raw(), wrap that whole string where it enters the markup instead: ${escapeHtml(…)}.",
      url:
        "'{{value}}' goes into a URL attribute of this Raw() markup unescaped, so it can end the attribute or be a javascript: URL. Build the tag from its element, whose URL setter checks it; if it has to stay a string, keep the attribute quoted and write escapeHtml(sanitizeUrl(…)) around the value, both from fluent-html.",
      unquoted:
        "'{{value}}' goes into a tag of this Raw() markup outside quotes, where a space in it starts a new attribute and escapeHtml() does not help. Build the tag from its element and pass the value to a setter.",
      srcdoc:
        "'{{value}}' goes into srcdoc, which the browser reads as HTML even after escapeHtml(). Build the tag with Iframe() and the document inside it from elements: .setSrcdoc(render(…)).",
      code:
        "'{{value}}' goes into JavaScript in this Raw() markup, where escapeHtml() does not protect it. Put the value in a data attribute of an element (.setDataAttrs({ … })) and read it from that element's dataset in the script.",
      json:
        "'{{value}}' goes into JSON in this Raw() markup, where a quote in it breaks the JSON, </script> ends the tag and escapeHtml() does not help. Build the whole object and make it the only thing inside the script tag: ${JSON.stringify({ … }).replace(/</g, \"\\\\u003c\")}.",
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    let find: ReturnType<typeof createDataFinder> | null = null;
    const reported = new Set<any>();
    const isNotText = (word: string, before: string): boolean => {
      const position = positionAfter(before);
      if (position === "code" || position === "json") return false;
      return NOT_TEXT.has(word) || (NOT_TEXT_IN_TAG.has(word) && position !== "text");
    };

    return {
      CallExpression(node: any) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "Raw" || node.arguments.length === 0) return;
        if (node.arguments[0].type === "Literal") return;
        find ??= createDataFinder(context.sourceCode, { passThrough: PASS_THROUGH, isNotText });
        for (const { node: value, text, before } of find(node.arguments[0])) {
          const position = positionAfter(before);
          if (reported.has(value) || position === "style") continue;
          reported.add(value);
          context.report({
            node: value,
            messageId: MESSAGE[position],
            data: { value: text.length > 60 ? `${text.slice(0, 60)}…` : text },
          });
        }
      },
    };
  },
};

export = rule;
