import { Rule } from "eslint";

// The click verbs stamp cursor-pointer themselves (swap-verbs keepClickableCursor),
// so a verb-chained anchor already has the affordance.
const CLICK_VERBS = new Set(["nav", "tab", "submit", "fragment", "fire"]);

// A browser shows the pointer on a link that has an address. `undefined`, `null` or "" may leave the link without one.
function hasAddress(arg: any): boolean {
  if (!arg) return false;
  if (arg.type === "TSAsExpression" || arg.type === "TSNonNullExpression") return hasAddress(arg.expression);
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

        // Walk up the AST to find if this A() call is the root of a chain
        // and check if cursor("pointer") exists anywhere in the chain above
        let current = node.parent;
        let hasCursorPointer = false;

        while (current) {
          // Pattern: current is MemberExpression whose parent is a CallExpression
          // e.g., A().cursor("pointer") => MemberExpression{object: A(), property: cursor} -> CallExpression
          if (
            current.type === "MemberExpression" &&
            current.object &&
            current.parent &&
            current.parent.type === "CallExpression" &&
            current.parent.callee === current
          ) {
            const call = current.parent;
            if (
              current.property.type === "Identifier" &&
              current.property.name === "cursor" &&
              call.arguments.length >= 1 &&
              call.arguments[0].type === "Literal" &&
              call.arguments[0].value === "pointer"
            ) {
              hasCursorPointer = true;
              break;
            }
            if (
              current.property.type === "Identifier" &&
              (CLICK_VERBS.has(current.property.name) ||
                (current.property.name === "setHref" && hasAddress(call.arguments[0])))
            ) {
              hasCursorPointer = true;
              break;
            }
            // Move up to the next link in the chain
            current = call.parent;
          } else {
            break;
          }
        }

        // Also check if cursor-pointer is set via setClass/addClass
        if (!hasCursorPointer) {
          current = node.parent;
          while (current) {
            if (
              current.type === "MemberExpression" &&
              current.parent &&
              current.parent.type === "CallExpression" &&
              current.parent.callee === current
            ) {
              const call = current.parent;
              const methodName = current.property.type === "Identifier" ? current.property.name : null;
              if (
                (methodName === "setClass" || methodName === "addClass") &&
                call.arguments.length >= 1 &&
                call.arguments[0].type === "Literal" &&
                typeof call.arguments[0].value === "string" &&
                call.arguments[0].value.split(/\s+/).includes("cursor-pointer")
              ) {
                hasCursorPointer = true;
                break;
              }
              current = call.parent;
            } else {
              break;
            }
          }
        }

        if (!hasCursorPointer) {
          // Find the outermost call in the chain to append .cursor("pointer")
          let outermost = node;
          let walk = node.parent;
          while (walk) {
            if (
              walk.type === "MemberExpression" &&
              walk.parent &&
              walk.parent.type === "CallExpression" &&
              walk.parent.callee === walk
            ) {
              outermost = walk.parent;
              walk = walk.parent.parent;
            } else {
              break;
            }
          }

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
