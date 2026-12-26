import type { SourceCode } from "eslint";
import { isElement } from "./element-setters";

/** One `.name(…)` link of a method chain. */
export type ChainLink = { name: string; call: any };

/** What a method chain starts from: `Input("text")` for `Input("text").setName("a").px("2")`. */
export function chainRoot(node: any): any {
  let current = node;
  while (current.type === "CallExpression" && current.callee.type === "MemberExpression") current = current.callee.object;
  return current;
}

/** The element a chain is built on (`Video`), also through a `const` that holds the start of it. Null when unknown. */
export function chainElement(node: any, sourceCode: SourceCode): string | null {
  let root = chainRoot(node);
  for (let hops = 0; root.type === "Identifier" && hops < 5; hops++) {
    const name = root.name;
    let scope: any = sourceCode.getScope(root);
    while (scope && !scope.set.has(name)) scope = scope.upper;
    const def = scope?.set.get(name).defs[0];
    if (def?.type !== "Variable" || def.parent.kind !== "const" || def.node.id.type !== "Identifier" || !def.node.init) return null;
    root = chainRoot(def.node.init);
  }
  return root.type === "CallExpression" && root.callee.type === "Identifier" ? root.callee.name : null;
}

/** Every link chained onto `root`, first to last. */
export function chainLinks(root: any): ChainLink[] {
  const links: ChainLink[] = [];
  for (let member = root.parent; member?.type === "MemberExpression"; member = member.parent.parent) {
    if (member.parent.type !== "CallExpression" || member.parent.callee !== member) break;
    if (member.property.type === "Identifier") links.push({ name: member.property.name, call: member.parent });
  }
  return links;
}

const KEEPS_CLASSES = /^(?:set(?!Class)[A-Z]|addStyle$|toggle$|hx[A-Z])/;

/**
 * True when the element may already have classes where this call stands, so `.setClass()` drops something that the
 * typed calls a fix writes instead would keep: an earlier `.p()` or `.nav()`, or a start the chain does not show.
 */
export function mayHaveClasses(call: any): boolean {
  let current = call.callee.object;
  while (current.type === "CallExpression" && current.callee.type === "MemberExpression") {
    const { property } = current.callee;
    const name = property.type === "Identifier" ? property.name : "";
    const attribute = name === "addAttribute" ? current.arguments[0]?.value : undefined;
    const isOtherAttribute = typeof attribute === "string" && attribute !== "class";
    if (!KEEPS_CLASSES.test(name) && !isOtherAttribute) return true;
    current = current.callee.object;
  }
  return !(current.type === "CallExpression" && current.callee.type === "Identifier" && isElement(current.callee.name));
}
