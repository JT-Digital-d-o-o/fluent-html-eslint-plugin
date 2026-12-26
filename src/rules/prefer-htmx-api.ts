import { Rule } from "eslint";
import { chainLinks, chainRoot } from "../chain";

// All hx-* attributes that have dedicated options in the HTMX API
const HX_ATTRIBUTES = new Set([
  "hx-get",
  "hx-post",
  "hx-put",
  "hx-patch",
  "hx-delete",
  "hx-trigger",
  "hx-target",
  "hx-swap",
  "hx-swap-oob",
  "hx-select",
  "hx-push-url",
  "hx-replace-url",
  "hx-vals",
  "hx-headers",
  "hx-include",
  "hx-encoding",
  "hx-validate",
  "hx-confirm",
  "hx-indicator",
  "hx-disable",
  "hx-sync",
  "hx-preserve",
  "hx-boost",
  "hx-config",
]);

// These two also work on an element that makes no request, where setHtmx() cannot set them: it needs an endpoint.
const WITHOUT_REQUEST = new Set(["hx-preserve", "hx-boost"]);
const REQUEST_ATTRIBUTE = /^hx-(?:get|post|put|patch|delete)$/;
const REQUEST_METHODS = new Set([
  "setHtmx", "hxGet", "hxPost", "nav", "tab", "submit", "fragment", "fire", "search", "onChange", "poll", "defer",
]);

function makesRequest(node: any): boolean {
  return chainLinks(chainRoot(node)).some(
    ({ name, call }) => REQUEST_METHODS.has(name) || (name === "addAttribute" && REQUEST_ATTRIBUTE.test(call.arguments[0]?.value)),
  );
}

const rule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        'Prefer the typed HTMX API (hxGet, hxPost, setHtmx) over .addAttribute("hx-*", ...). The HTMX API provides type safety, autocomplete, and consolidates multiple attributes into a single call.',
      category: "Best Practices",
      recommended: true,
    },
    messages: {
      preferHtmxApi:
        'Use the HTMX API (hxGet, hxPost, setHtmx) instead of .addAttribute("{{attr}}", ...). The HTMX API provides type safety and consolidates hx-* attributes into a single options object.',
      preferPartial:
        'Use Partial(ids.region, view) instead of .addAttribute("hx-swap-oob", ...): it updates that region beside the main answer, and the id is checked.',
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    return {
      CallExpression(node: any) {
        if (node.callee.type !== "MemberExpression") return;
        if (
          node.callee.property.type !== "Identifier" ||
          node.callee.property.name !== "addAttribute"
        )
          return;

        if (node.arguments.length < 1) return;
        const attrArg = node.arguments[0];

        if (attrArg.type !== "Literal" || typeof attrArg.value !== "string") return;

        const attrName = attrArg.value;
        if (!HX_ATTRIBUTES.has(attrName)) return;

        if (WITHOUT_REQUEST.has(attrName) && !makesRequest(node)) return;

        context.report({
          node,
          messageId: attrName === "hx-swap-oob" ? "preferPartial" : "preferHtmxApi",
          data: { attr: attrName },
        });
      },
    };
  },
};

export = rule;
