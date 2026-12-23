import { Rule } from "eslint";

// An Img() chain that ends with no alt. An image held in a variable is skipped: the alt may be set on it later.

const HANDS_TAG_ON = new Set(["apply", "when", "whenElse", "whenMatch"]);

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "Require an alt text on every Img(): .setAlt(\"\") for a decorative image, a description for any other",
      category: "Possible Errors",
      recommended: true,
    },
    messages: {
      missingAlt:
        "This Img() has no alt text, so a screen reader may read out its file name. Add .setAlt() with what the image shows, or .setAlt(\"\") if it is decoration or the text next to it already says it.",
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    /** A preset or a branch that names the alt, or a preset defined elsewhere, which may. */
    function maySetAlt(call: any): boolean {
      const handlers = call.callee.property.name === "apply" ? call.arguments : call.arguments.slice(1);
      return handlers.some(
        (arg: any) =>
          (arg.type !== "ArrowFunctionExpression" && arg.type !== "FunctionExpression" && arg.type !== "ObjectExpression") ||
          /\balt\b|setAlt/i.test(context.sourceCode.getText(arg)),
      );
    }

    return {
      CallExpression(node: any) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "Img") return;

        let end = node;
        while (end.parent.type === "MemberExpression" && end.parent.object === end && end.parent.parent.type === "CallExpression") {
          const call = end.parent.parent;
          const method = end.parent.property.name;
          if (method === "setAlt") return;
          if (method === "addAttribute" && call.arguments[0]?.value === "alt") return;
          if (HANDS_TAG_ON.has(method) && maySetAlt(call)) return;
          end = call;
        }
        if (end.parent.type === "VariableDeclarator" || end.parent.type === "AssignmentExpression") return;
        context.report({ node, messageId: "missingAlt" });
      },
    };
  },
};

export = rule;
