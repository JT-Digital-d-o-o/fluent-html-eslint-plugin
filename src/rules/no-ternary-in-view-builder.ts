import { Rule } from "eslint";

const ELEMENT_FUNCTIONS = new Set([
  // Structural
  "Div", "Main", "Header", "Footer", "Section", "Article", "Nav", "Aside",
  "Figure", "Figcaption", "Address", "Hgroup", "Search",
  // Text
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "Span", "Blockquote", "Pre", "Code", "Hr", "Br", "Wbr",
  // Inline
  "Strong", "Em", "B", "I", "U", "S", "Mark", "Small", "Sub", "Sup",
  "Abbr", "Cite", "Q", "Dfn", "Kbd", "Samp", "Var", "Bdi", "Bdo", "Ruby", "Rt", "Rp",
  // Lists
  "Ul", "Ol", "Li", "Dl", "Dt", "Dd", "Menu",
  // Tables
  "Table", "Thead", "Tbody", "Tfoot", "Tr", "Th", "Td", "Caption", "Colgroup", "Col",
  // Forms
  "Form", "Input", "Textarea", "Button", "Label", "Select", "Option", "Optgroup",
  "Datalist", "Fieldset", "Legend", "Output",
  // Interactive
  "Details", "Summary", "Dialog",
  // Media
  "Img", "Picture", "Source", "Video", "Audio", "Track", "Canvas", "Svg",
  // SVG
  "Path", "Circle", "Rect", "Line", "Polygon", "Polyline", "Ellipse", "G", "Defs", "Use", "Text", "Tspan",
  // Embedded
  "Iframe", "ObjectEl", "Embed",
  // Links
  "A", "MapEl", "Area",
  // Document
  "HTML", "Head", "Body", "Title", "Noscript", "Template",
  // Data
  "Time", "Data", "Progress", "Meter",
  // Web Components
  "Slot",
  // Utilities
  "El",
]);

function isElementCall(node: any): boolean {
  return node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    ELEMENT_FUNCTIONS.has(node.callee.name);
}

function isLiteral(node: any): boolean {
  if (node.type === "Literal") return true;
  if (node.type === "TemplateLiteral") return true;
  if (node.type === "NullLiteral") return true;
  // null is parsed as Literal with value null
  return false;
}

function couldBeViewElement(node: any): boolean {
  if (isLiteral(node)) return false;
  if (isElementCall(node)) return true;
  // Chain like Div().addClass("x") — walk up the member expression
  if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
    return couldBeViewElement(node.callee.object);
  }
  // Nested ternary
  if (node.type === "ConditionalExpression") {
    return couldBeViewElement(node.consequent) || couldBeViewElement(node.alternate);
  }
  // Unknown (variable, non-element function call, etc.) — don't flag
  return false;
}

function hasSideWithViewElement(node: any): boolean {
  return couldBeViewElement(node.consequent) || couldBeViewElement(node.alternate);
}

function isEmpty(node: any): boolean {
  return (node.type === "Literal" && (node.value === null || node.value === "")) || (node.type === "Identifier" && node.name === "undefined");
}

function advice(ternary: any): string {
  if (isEmpty(ternary.alternate)) return "IfThen(condition, () => …)";
  if (isEmpty(ternary.consequent)) return "IfThen(!(condition), () => …)";
  return "IfThenElse(condition, () => …, () => …)";
}

const CONDITION =
  "Unlike a ternary, only false, null and undefined count as false: write (condition) || null where it can be \"\", 0 or NaN. A value that can be null reaches the first callback without the null: (value) => ….";

const rule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow ternary expressions as children in View builder element functions. Use IfThenElse() or IfThen() instead.",
      category: "Best Practices",
      recommended: true,
    },
    messages: {
      noTernaryInViewBuilder:
        `Avoid ternary expressions as children in {{name}}(). Use {{advice}} instead. ${CONDITION}`,
      noTernaryAssignment:
        `Avoid assigning a Tag ternary to \`{{name}}\` — the variable form hides the same branch. Use {{advice}} (or Match on a discriminant) instead. ${CONDITION}`,
    },
    schema: [],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    return {
      // The audit's escapee: `const x = cond ? Tag : Tag` handed to an element later.
      // Both sides being element chains makes this view-building with near-certainty,
      // so the assignment itself is flagged — no data-flow tracking needed.
      VariableDeclarator(node: any) {
        if (
          node.init &&
          node.init.type === "ConditionalExpression" &&
          couldBeViewElement(node.init.consequent) &&
          couldBeViewElement(node.init.alternate)
        ) {
          context.report({
            node: node.init,
            messageId: "noTernaryAssignment",
            data: { name: node.id.type === "Identifier" ? node.id.name : "…", advice: advice(node.init) },
          });
        }
      },

      AssignmentExpression(node: any) {
        if (
          node.right.type === "ConditionalExpression" &&
          couldBeViewElement(node.right.consequent) &&
          couldBeViewElement(node.right.alternate)
        ) {
          context.report({
            node: node.right,
            messageId: "noTernaryAssignment",
            data: { name: node.left.type === "Identifier" ? node.left.name : "…", advice: advice(node.right) },
          });
        }
      },

      CallExpression(node: any) {
        if (!isElementCall(node)) return;

        const funcName = node.callee.name;

        for (const arg of node.arguments) {
          if (arg.type === "ConditionalExpression" && hasSideWithViewElement(arg)) {
            context.report({
              node: arg,
              messageId: "noTernaryInViewBuilder",
              data: { name: funcName, advice: advice(arg) },
            });
          }

          // Also check inside array children: Div([cond ? A() : B()])
          if (arg.type === "ArrayExpression") {
            for (const el of arg.elements) {
              if (el && el.type === "ConditionalExpression" && hasSideWithViewElement(el)) {
                context.report({
                  node: el,
                  messageId: "noTernaryInViewBuilder",
                  data: { name: funcName, advice: advice(el) },
                });
              }
            }
          }
        }
      },
    };
  },
};

export = rule;
