import { Rule } from "eslint";
import { chainLinks } from "../chain";

// The click verbs stamp cursor-pointer themselves (swap-verbs keepClickableCursor),
// so a verb-chained anchor already has the affordance.
const CLICK_VERBS = new Set(["nav", "tab", "submit", "fragment", "fire"]);

// A browser shows the pointer on a link that has an address. `undefined`, `null`, "" or `user?.url` may leave the link without one.
function hasAddress(arg: any): boolean {
  if (!arg) return false;
  if (arg.type === "TSAsExpression" || arg.type === "TSNonNullExpression") return hasAddress(arg.expression);
  if (arg.type === "ChainExpression") return false;
  if (arg.type === "Identifier") return arg.name !== "undefined";
  if (arg.type === "Literal") return arg.value !== "" && arg.value !== null;
  if (arg.type === "TemplateLiteral") return arg.expressions.length > 0 || arg.quasis[0].value.raw !== "";
  if (arg.type === "ConditionalExpression") return hasAddress(arg.consequent) && hasAddress(arg.alternate);
  if (arg.type === "LogicalExpression") return arg.operator !== "&&" && hasAddress(arg.right);
  return true;
}

const rule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        'An A() with no address and no click verb shows no pointer, so it needs .cursor("pointer")',
      category: "Best Practices",
      recommended: true,
    },
    messages: {
      missingCursorPointer:
        'This A() shows no pointer: a browser gives one to a link with an address (.setHref()), and .nav(), .tab(), .submit(), .fragment() and .fire() set it. Add .cursor("pointer") if it can be clicked.',
    },
    fixable: "code",
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    return {
      CallExpression(node: any) {
        // Look for A(...) calls — the anchor factory function
        if (
          node.callee.type !== "Identifier" ||
          node.callee.name !== "A"
        ) {
          return;
        }

        const links = chainLinks(node);
        const addresses = links.flatMap(({ name, call: { arguments: args } }) =>
          name === "setHref" ? [args[0]] : name === "addAttribute" && args[0]?.value === "href" ? [args[1]] : [],
        );
        const hasPointer =
          hasAddress(addresses[addresses.length - 1]) ||
          links.some(({ name, call }) => {
            const value = call.arguments[0]?.type === "Literal" ? call.arguments[0].value : undefined;
            if (name === "cursor") return value === "pointer";
            if (name === "setClass" || name === "addClass") return typeof value === "string" && value.split(/\s+/).includes("cursor-pointer");
            return CLICK_VERBS.has(name);
          });

        if (!hasPointer) {
          const outermost = links.length > 0 ? links[links.length - 1].call : node;
          context.report({
            node,
            messageId: "missingCursorPointer",
            fix(fixer) {
              return fixer.insertTextAfter(outermost, '.cursor("pointer")');
            },
          });
        }
      },
    };
  },
};

export = rule;
