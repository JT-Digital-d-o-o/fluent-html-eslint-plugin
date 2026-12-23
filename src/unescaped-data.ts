// Finds the run-time values a string of markup or code interpolates directly: `${user.name}` in a template literal,
// a `+`, a `.map(…).join("")`, or a local const or function that builds one of those. Syntactic, with the checker
// used only to drop numbers and closed literal unions when the app lints with types.
//
// Run-time means a parameter, or a member of a parameter, of an awaited local or of a local computed from those.
// Any other call is taken to have escaped its result, so silence does not mean the string is safe: .replace(),
// JSON.stringify(), `+=`, push(), reduce() and imported functions are all out of sight.

import { SourceCode } from "eslint";

/** `node` is the interpolated expression, `before` the text the markup or code has up to it. */
export type DataValue = { node: any; text: string; before: string };

type Options = {
  /** String methods that leave the text dangerous in this context. */
  passThrough: ReadonlySet<string>;
  /** Whether the last word of a name (`svg` in `iconSvg`) says the value is not plain text in that position. */
  isNotText: (word: string, before: string) => boolean;
};

const FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);
const ITERATORS = new Set(["map", "flatMap"]);
const CONTROL_FLOW = new Set(["ForEach", "ForEachElse", "ForEachKeyed", "Intersperse", "IfThen", "IfThenElse", "Match"]);
const MAX_DEPTH = 6;

function unwrap(node: any): any {
  let n = node;
  while (n && (n.type === "TSAsExpression" || n.type === "TSNonNullExpression" || n.type === "TSSatisfiesExpression" || n.type === "ChainExpression")) {
    n = n.expression;
  }
  return n;
}

function lastWord(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/).filter(Boolean);
  if (/class_?names?$/i.test(name)) return "class";
  return (words[words.length - 1] ?? "").toLowerCase();
}

function propertyName(member: any): string | null {
  if (!member.computed && member.property.type === "Identifier") return member.property.name;
  return null;
}

/** True when the annotation can only be a number, a boolean, null or a literal: nothing to escape. */
function isClosedType(type: any): boolean {
  if (!type) return false;
  switch (type.type) {
    case "TSNumberKeyword":
    case "TSBooleanKeyword":
    case "TSBigIntKeyword":
    case "TSNullKeyword":
    case "TSUndefinedKeyword":
    case "TSLiteralType":
      return true;
    case "TSUnionType":
      return type.types.every(isClosedType);
    default:
      return false;
  }
}

export function createDataFinder(sourceCode: SourceCode, options: Options): (node: any) => DataValue[] {
  const scopes = sourceCode.scopeManager;
  const services = (sourceCode as any).parserServices;
  // Without a tsconfig, parser v5 still hands over a program of the one file, where every import is `any`.
  const checker = services?.hasFullTypeInformation === false ? undefined : services?.program?.getTypeChecker?.();

  function resolve(identifier: any): any | null {
    let scope: any = null;
    for (let n = identifier; n && !scope; n = n.parent) scope = scopes.acquire(n, true);
    for (; scope; scope = scope.upper) {
      const variable = scope.set.get(identifier.name);
      if (variable) return variable.defs[0] ?? null;
    }
    return null;
  }

  function typeDeclaration(name: string): any | null {
    for (const statement of sourceCode.ast.body as any[]) {
      const d = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (d?.type === "TSTypeAliasDeclaration" && d.id.name === name) return d.typeAnnotation;
      if (d?.type === "TSInterfaceDeclaration" && d.id.name === name) return d.body;
    }
    return null;
  }

  function memberType(type: any, name: string): any | null {
    let t = type;
    if (t?.type === "TSTypeReference" && t.typeName.type === "Identifier") t = typeDeclaration(t.typeName.name);
    const members = t?.type === "TSTypeLiteral" ? t.members : t?.type === "TSInterfaceBody" ? t.body : null;
    const found = members?.find((m: any) => m.type === "TSPropertySignature" && m.key?.name === name);
    return found?.typeAnnotation?.typeAnnotation ?? null;
  }

  function annotationOf(node: any): any | null {
    if (node.type === "MemberExpression") {
      const name = propertyName(node);
      return name === null ? null : memberType(annotationOf(unwrap(node.object)), name);
    }
    if (node.type !== "Identifier") return null;
    const def = resolve(node);
    if (def?.type !== "Parameter") return null;
    for (const raw of def.node.params) {
      const param = raw.type === "AssignmentPattern" ? raw.left : raw;
      const type = param.typeAnnotation?.typeAnnotation;
      if (param.type === "Identifier" && param.name === node.name) return type ?? null;
      if (param.type === "ObjectPattern") {
        const property = param.properties.find((p: any) => p.type === "Property" && (p.value.left ?? p.value).name === node.name);
        if (property) return property.key.type === "Identifier" ? memberType(type, property.key.name) : null;
      }
    }
    return null;
  }

  function isClosed(node: any): boolean {
    if (isClosedType(annotationOf(node))) return true;
    const tsNode = checker && services.esTreeNodeToTSNodeMap?.get(node);
    if (!tsNode) return false;
    const type = checker.getTypeAtLocation(tsNode);
    const parts: any[] = type.isUnion?.() ? type.types : [type];
    // By name: the TypeFlags bits move between TypeScript releases, and the plugin does not import typescript.
    return parts.every((t) => t.isLiteral?.() || /^(number|bigint|boolean|true|false|null|undefined)$/.test(checker.typeToString(t)));
  }

  /** `ROWS` for the callback in `ROWS.map((row) => …)` or `ForEach(ROWS, (row) => …)`, whose row is data only when it is. */
  function rowSource(fn: any): any | null {
    const call = fn.parent;
    if (call?.type !== "CallExpression" || !call.arguments.includes(fn)) return null;
    const callee = unwrap(call.callee);
    if (callee.type === "MemberExpression") return callee.object;
    return callee.type === "Identifier" && CONTROL_FLOW.has(callee.name) ? call.arguments[0] : null;
  }

  /** Whether the value comes in at run time. */
  function isData(node: any, depth = 0): boolean {
    const n = unwrap(node);
    if (!n || depth > MAX_DEPTH) return false;
    if (n.type === "MemberExpression") return isData(n.object, depth + 1);
    if (n.type === "AwaitExpression") return true;
    if (n.type === "LogicalExpression") return isData(n.left, depth + 1) || isData(n.right, depth + 1);
    if (n.type === "CallExpression") {
      const callee = unwrap(n.callee);
      return callee.type === "MemberExpression" ? isData(callee.object, depth + 1) : n.arguments.some((a: any) => isData(a, depth + 1));
    }
    if (n.type !== "Identifier") return false;
    const def = resolve(n);
    if (def?.type === "Parameter") {
      const source = rowSource(def.node);
      if (source === null) return true;
      const first = def.node.params[0];
      const isRow = first.range[0] <= def.name.range[0] && def.name.range[1] <= first.range[1];
      return isRow && isData(source, depth + 1);
    }
    if (def?.type === "Variable" && def.node.init) return isData(def.node.init, depth + 1);
    if (def?.type === "Variable") {
      const loop = def.node.parent?.parent;
      return loop?.type === "ForOfStatement" && isData(loop.right, depth + 1);
    }
    return false;
  }

  function returnsOf(fn: any): any[] {
    if (fn.body.type !== "BlockStatement") return [fn.body];
    const found: any[] = [];
    const visit = (n: any): void => {
      if (!n || typeof n.type !== "string" || FUNCTIONS.has(n.type)) return;
      if (n.type === "ReturnStatement") {
        if (n.argument) found.push(n.argument);
        return;
      }
      for (const key of sourceCode.visitorKeys[n.type] ?? []) {
        const child = n[key];
        if (Array.isArray(child)) child.forEach(visit);
        else visit(child);
      }
    };
    visit(fn.body);
    return found;
  }

  function functionOf(callee: any): any | null {
    if (callee.type !== "Identifier") return null;
    const def = resolve(callee);
    if (def?.type === "FunctionName") return def.node.body ? def.node : null;
    const init = def?.type === "Variable" ? unwrap(def.node.init) : null;
    return init && FUNCTIONS.has(init.type) ? init : null;
  }

  function buildsText(node: any): boolean {
    const n = unwrap(node);
    return n?.type === "TemplateLiteral" || n?.type === "BinaryExpression" || n?.type === "CallExpression";
  }

  function staticText(node: any): string {
    const n = unwrap(node);
    if (n?.type === "Literal") return String(n.value);
    if (n?.type === "TemplateLiteral") return n.quasis.map((q: any) => q.value.cooked ?? "").join("");
    if (n?.type === "BinaryExpression") return staticText(n.left) + staticText(n.right);
    return "";
  }

  return function find(root: any): DataValue[] {
    const found = new Map<any, DataValue>();
    const seen = new Set<any>();

    /** What the caller handed a helper of this file, which may be markup or escaped already: `li(escapeHtml(name))`. */
    function isHelperArgument(node: any): boolean {
      const n = unwrap(node);
      if (n?.type === "CallExpression" && n.callee.type === "MemberExpression") return isHelperArgument(n.callee.object);
      const def = n?.type === "Identifier" ? resolve(n) : null;
      if (def?.type !== "Parameter" || !def.node.params.some((p: any) => (p.left ?? p) === def.name)) return false;
      if (seen.has(def.node)) return true;
      const source = rowSource(def.node);
      return source !== null && isHelperArgument(source);
    }

    // `site` is the expression that sits in the longer string, or null while the value is passed whole: a whole
    // value is the caller's own markup or code, and nothing here can tell it from data.
    function leaf(n: any, before: string, site: any): void {
      const name = n.type === "MemberExpression" ? propertyName(n) : n.name;
      if (site === null || found.has(site) || name === null || options.isNotText(lastWord(name), before)) return;
      if (!isData(n) || isClosed(n) || isHelperArgument(n)) return;
      found.set(site, { node: site, text: sourceCode.getText(site), before });
    }

    function visit(node: any, before: string, site: any, depth: number): void {
      const n = unwrap(node);
      if (!n || depth > MAX_DEPTH) return;
      switch (n.type) {
        case "TemplateLiteral": {
          let text = before;
          n.quasis.forEach((quasi: any, i: number) => {
            text += quasi.value.cooked ?? "";
            const expression = n.expressions[i];
            if (expression) visit(expression, text, expression, depth);
          });
          return;
        }
        case "BinaryExpression":
          if (n.operator !== "+") return;
          visit(n.left, before, n.left, depth);
          visit(n.right, before + staticText(n.left), n.right, depth);
          return;
        // Wrapping `open ? user.name : "<br>"` whole would escape the other branch too.
        case "ConditionalExpression": {
          const inPlace = site !== null && unwrap(site) === n;
          visit(n.consequent, before, inPlace ? n.consequent : site, depth);
          visit(n.alternate, before, inPlace ? n.alternate : site, depth);
          return;
        }
        case "LogicalExpression": {
          const inPlace = n.operator === "&&" && site !== null && unwrap(site) === n;
          if (n.operator !== "&&") visit(n.left, before, site, depth);
          visit(n.right, before, inPlace ? n.right : site, depth);
          return;
        }
        case "MemberExpression":
          leaf(n, before, site);
          return;
        case "Identifier": {
          const def = resolve(n);
          const init = def?.type === "Variable" && def.node.id.type === "Identifier" ? def.node.init : null;
          if (!init) return leaf(n, before, site);
          if (options.isNotText(lastWord(n.name), before) && !buildsText(init)) return;
          visit(init, before, site, depth + 1);
          return;
        }
        case "CallExpression":
          visitCall(n, before, site, depth);
      }
    }

    function visitCall(n: any, before: string, site: any, depth: number): void {
      const callee = unwrap(n.callee);
      if (callee.type === "MemberExpression") {
        const method = propertyName(callee);
        if (method === null) return;
        if (method === "join") return visit(callee.object, before, site ?? n, depth);
        if (ITERATORS.has(method)) {
          const fn = n.arguments[0];
          if (fn && FUNCTIONS.has(fn.type)) for (const r of returnsOf(fn)) visit(r, before, site, depth + 1);
          return;
        }
        if (options.passThrough.has(method)) visit(callee.object, before, site, depth);
        return;
      }
      if (callee.type === "Identifier" && callee.name === "String") return visit(n.arguments[0], before, site, depth);
      const fn = functionOf(callee);
      if (!fn || seen.has(fn)) return;
      seen.add(fn);
      for (const r of returnsOf(fn)) visit(r, before, null, depth + 1);
    }

    visit(root, "", null, 0);
    return [...found.values()];
  };
}
