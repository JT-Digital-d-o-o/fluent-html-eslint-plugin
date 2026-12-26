import { Rule } from "eslint";
import { analyzeToken, isTailwindToken, TokenAnalysis } from "../tailwind-token";
import { mayHaveClasses } from "../chain";
import { getVariantTables } from "../derive-fixable";

// The CI-blocking guard on raw Tailwind strings (llm-styling/escape-hatch;
// supersedes no-known-modifiers-in-setclass). Every whitespace token in an
// addClass/setClass/setClasses literal is analyzed: variant heads stripped
// (bracket-aware), then flagged when the derived fix table maps it, when it is
// Tailwind-shaped with a real Tailwind root, or when it carries a known
// variant head. Prefix-anchored — `sidebar-backdrop`/`entry-row` never match.
// Autofix rewrites the whole call to the fluent chain when EVERY flagged token
// is mappable (variant tokens included, via .on()/.at() wrappers).

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Tailwind utility classes in raw class strings (addClass/setClass) — they bypass the typed surface, the safelist extractor, and conflict detection",
      category: "Possible Errors",
      recommended: true,
    },
    fixable: "code",
    messages: {
      replaceWith:
        "'{{className}}' in .{{callee}}() bypasses the typed surface. Replace with: {{fluentChain}}. [autofix]",
      tailwindNoMethod:
        "'{{className}}' in .{{callee}}() is a Tailwind '{{root}}-*' utility with no fluent method. Use .cssProp() for arbitrary CSS, or file the vocab gap — raw strings are invisible to conflict detection.",
      conditional:
        "'{{className}}' in a conditional .setClasses() entry bypasses the typed surface. Take it out of the entry and chain .when({{condition}}, (t) => t{{fluentChain}}) after the .setClasses() call.",
      classAttribute:
        "'{{className}}' in .addAttribute(\"class\", …) bypasses the typed surface. Remove the attribute, chain {{fluentChain}} instead, and move any class in it that is not Tailwind to .cssClass().",
      variantNoMethod:
        "'{{className}}' in .{{callee}}() bypasses the typed surface. Move it into a variant style object — {{variantForm}} — using the canonical style keys, or cssProp: [\"property\", \"value\"] where none fits.",
    },
    schema: [
      {
        type: "object" as const,
        properties: {
          ignoredClasses: {
            type: "array" as const,
            items: { type: "string" as const },
            uniqueItems: true,
            description: "Class names to ignore (prefer .cssClass() for legit non-Tailwind classes)",
          },
        },
        additionalProperties: false,
      },
    ],
  },

  create(context: Rule.RuleContext): Rule.RuleListener {
    const options = context.options[0] as { ignoredClasses?: string[] } | undefined;
    const ignoredClasses = new Set(options?.ignoredClasses ?? []);

    function report(node: any, calleeName: string, a: TokenAnalysis, fix?: (fixer: Rule.RuleFixer) => Rule.Fix): void {
      if (a.fluentChain !== null) {
        context.report({
          node,
          messageId: "replaceWith",
          data: { callee: calleeName, className: a.token, fluentChain: a.fluentChain },
          ...(fix ? { fix } : {}),
        });
      } else if (a.heads.length > 0 && a.headsKnown) {
        const head = a.heads[0];
        const tier1 = getVariantTables().tier1ByPrefix[head];
        context.report({
          node,
          messageId: "variantNoMethod",
          data: {
            callee: calleeName,
            className: a.token,
            variantForm: tier1 !== undefined ? `.${tier1}({ ... })` : `.variant("${head}", { ... })`,
          },
        });
      } else if (a.classification.kind === "tailwind-unmapped") {
        context.report({
          node,
          messageId: "tailwindNoMethod",
          data: { callee: calleeName, className: a.token, root: a.classification.root },
        });
      }
    }

    /**
     * The string literals a setClasses entry can put on the element, each with the .when() condition that keeps its
     * meaning: .when() skips only false, null and undefined, so `""` and `0` have to go through Boolean(). One
     * Boolean() around all of it, since `Boolean(user) && user.on` does not narrow `user`.
     */
    function classLiterals(entry: any, conditions: string[] = []): { node: any; condition: string | null }[] {
      if (entry.type === "Literal") {
        if (typeof entry.value !== "string") return [];
        const [first] = conditions;
        if (conditions.length > 1) return [{ node: entry, condition: `Boolean(${conditions.join(" && ")})` }];
        return [{ node: entry, condition: first === undefined || first.startsWith("!(") ? first ?? null : `Boolean${first}` }];
      }
      // Put on one line, a `//` comment would swallow the rest and a template literal would change.
      const text = (node: any): string => {
        const source = context.sourceCode.getText(node);
        return source.includes("\n") ? `(<the condition from line ${node.loc.start.line}>)` : `(${source})`;
      };
      if (entry.type === "LogicalExpression" && entry.operator === "&&") {
        return classLiterals(entry.right, [...conditions, text(entry.left)]);
      }
      if (entry.type === "ConditionalExpression") {
        return [
          ...classLiterals(entry.consequent, [...conditions, text(entry.test)]),
          ...classLiterals(entry.alternate, [...conditions, `!${text(entry.test)}`]),
        ];
      }
      return [];
    }

    function analyze(value: string): { flagged: TokenAnalysis[]; remaining: string[] } {
      const flagged: TokenAnalysis[] = [];
      const remaining: string[] = [];
      for (const token of value.split(/\s+/).filter(Boolean)) {
        if (ignoredClasses.has(token)) {
          remaining.push(token);
          continue;
        }
        const a = analyzeToken(token);
        if (isTailwindToken(a)) flagged.push(a);
        else remaining.push(token);
      }
      return { flagged, remaining };
    }

    return {
      CallExpression(node: any) {
        if (node.callee.type !== "MemberExpression" || node.callee.property.type !== "Identifier") return;
        const calleeName: string = node.callee.property.name;
        if (calleeName !== "setClass" && calleeName !== "addClass" && calleeName !== "setClasses" && calleeName !== "addAttribute") return;
        if (node.arguments.length === 0) return;
        const arg = node.arguments[0];

        // setClasses([...]) — analyze each literal element, no autofix
        if (calleeName === "setClasses") {
          if (arg.type !== "ArrayExpression") return;
          for (const element of arg.elements) {
            if (!element) continue;
            for (const { node: literal, condition } of classLiterals(element)) {
              for (const a of analyze(literal.value).flagged) {
                if (condition !== null && a.fluentChain !== null) {
                  context.report({ node: literal, messageId: "conditional", data: { className: a.token, condition, fluentChain: a.fluentChain } });
                } else {
                  report(literal, calleeName, a);
                }
              }
            }
          }
          return;
        }

        // Not fixed: the element may have classes the attribute is losing to today.
        if (calleeName === "addAttribute") {
          const value = node.arguments[1];
          if (arg.value !== "class" || value?.type !== "Literal" || typeof value.value !== "string") return;
          for (const a of analyze(value.value).flagged) {
            if (a.fluentChain !== null) {
              context.report({ node: value, messageId: "classAttribute", data: { className: a.token, fluentChain: a.fluentChain } });
            } else {
              report(value, calleeName, a);
            }
          }
          return;
        }

        if (arg.type === "Literal" && typeof arg.value === "string") {
          const { flagged, remaining } = analyze(arg.value);
          if (flagged.length === 0) return;

          // Whole-call autofix only when every flagged token has a fluent chain and no class gets lost or comes back.
          const allMappable = flagged.every((a) => a.fluentChain !== null);
          const fix = allMappable && !(calleeName === "setClass" && mayHaveClasses(node))
            ? (fixer: Rule.RuleFixer): Rule.Fix => {
                const chain = flagged.map((a) => a.fluentChain).join("");
                const keep = remaining.length > 0 ? `.${calleeName}("${remaining.join(" ")}")` : "";
                const dotStart = node.callee.property.range[0] - 1;
                // setClass replaces what stands before it, so what it keeps goes first
                return fixer.replaceTextRange([dotStart, node.range[1]], calleeName === "setClass" ? keep + chain : chain + keep);
              }
            : undefined;

          // Attach the fix to the first report only — one applied fix rewrites the call.
          flagged.forEach((a, i) => report(arg, calleeName, a, i === 0 ? fix : undefined));
          return;
        }

        // Template literals: analyze the static parts, no autofix.
        if (arg.type === "TemplateLiteral") {
          for (const quasi of arg.quasis) {
            if (!quasi.value.cooked) continue;
            for (const a of analyze(quasi.value.cooked).flagged) report(arg, calleeName, a);
          }
        }
      },
    };
  },
};

export = rule;
