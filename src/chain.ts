import type { SourceCode } from "eslint";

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
