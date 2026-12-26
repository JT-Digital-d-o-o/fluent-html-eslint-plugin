// Follows each message to the letter: the code it reports, the code after doing what it says, and what the second
// renders on the installed fluent-html. The rewritten code must also type-check against it and lint clean under every
// recommended rule, and every message of a recommended rule needs a case here.

const assert = require("assert");
const path = require("path");
const ts = require("typescript");
const { Linter } = require("eslint");
const fluent = require("fluent-html");
const plugin = require("../dist/index");
const { UNIT_METHODS } = require("../dist/vocab.generated");

const linter = new Linter();
linter.defineRules(Object.fromEntries(Object.entries(plugin.rules).map(([id, rule]) => [`fluent-html/${id}`, rule])));
const rules = plugin.configs.recommended.rules;

function lint(code) {
  return linter.verify(code, { parserOptions: { ecmaVersion: 2020, sourceType: "module" }, rules });
}

function rendered(code, ...args) {
  const view = new Function(...Object.keys(fluent), `return (${code});`)(...Object.values(fluent));
  return fluent.render(typeof view === "function" ? view(...args) : view);
}

// What an app adds around the library: its `.nav()`, its color tokens, its routes and ids.
const HEADER = `import { ${Object.keys(fluent).join(", ")}, type HTMX, type VariantStyleObject } from "fluent-html";
declare module "fluent-html" {
  interface FluentCustomMethods { nav(route: HTMX): this }
  interface FluentCustomColors { danger: true; dim: true }
}
const routes = defineRoutes("/users", { page: { path: "/" }, save: { method: "post", path: "/save" } } as const);
const ids = defineIds(["userList", "region"] as const);
type User = { name: string; first: string; last: string; url: string; count: number };
declare const maybeUser: User | null, on: boolean, kind: "a" | "b", names: string[], path: string;
`;

/** The type errors of each snippet, all in one program. */
function typeErrors(snippets) {
  const file = path.join(__dirname, "follow-message.virtual.ts");
  const options = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, types: [] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  const starts = [];
  let text = HEADER;
  for (const code of snippets) {
    starts.push(text.length);
    text += `{ ${code} }\n`;
  }
  host.fileExists = (name) => name === file || fileExists(name);
  host.getSourceFile = (name, ...rest) => (name === file ? ts.createSourceFile(name, text, ...rest) : getSourceFile(name, ...rest));
  const errors = snippets.map(() => []);
  for (const d of ts.getPreEmitDiagnostics(ts.createProgram([file], options, host))) {
    const message = `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
    const at = starts.findLastIndex((start) => start <= d.start);
    assert(d.file?.fileName === file && at >= 0, `outside the snippets: ${message}`);
    errors[at].push(message);
  }
  return errors;
}

// The check itself has to see what it is for: two Boolean() calls do not narrow, and Tag has no .children().
assert.deepStrictEqual(
  typeErrors([
    '((u: { on: boolean } | null) => Div().when(Boolean(u) && Boolean(u.on), (t) => t.p("4")));',
    'Div().when(on, (t) => t.children(Span("x")));',
    "Div(IfThenElse(on, () => Span(), () => P()));",
  ]).map((errors) => errors.map((e) => e.split(" ")[0])),
  [["TS18047"], ["TS2339"], []],
);

const HOSTILE = { name: `"><img src=x onerror=alert(1)>'`, url: "javascript:alert(1)" };
const NAME = "&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&#39;";

const cases = [
  {
    message: "unescaped, as elements",
    rule: "no-unescaped-data-in-raw",
    says: "Build the markup from elements",
    before: "(u) => Raw(`<b>${u.name}</b>`)",
    after: "(u) => B(u.name)",
    args: [HOSTILE],
    html: `<b>${NAME}</b>`,
  },
  {
    message: "unescaped, in text",
    rule: "no-unescaped-data-in-raw",
    says: "wrap it in escapeHtml() from fluent-html, which is enough in text or a quoted attribute",
    before: "(u) => Raw(`<b>${u.name}</b>`)",
    after: "(u) => Raw(`<b>${escapeHtml(u.name)}</b>`)",
    args: [HOSTILE],
    html: `<b>${NAME}</b>`,
  },
  {
    message: "unescaped, in a string that is also shown as text",
    rule: "no-unescaped-data-in-raw",
    says: "wrap that whole string where it enters the markup instead: ${escapeHtml(…)}",
    before: "(u) => { const name = `${u.first} ${u.last}`; return Div(name, Raw(`<b>${name}</b>`)); }",
    after: "(u) => { const name = `${u.first} ${u.last}`; return Div(name, Raw(`<b>${escapeHtml(name)}</b>`)); }",
    args: [{ first: "A&B", last: "<i>" }],
    html: "<div>A&amp;B &lt;i&gt;\n<b>A&amp;B &lt;i&gt;</b></div>",
  },
  {
    message: "unescaped, in a quoted attribute",
    rule: "no-unescaped-data-in-raw",
    says: "wrap it in escapeHtml()",
    before: "(u) => Raw(`<b title=\"${u.name}\">x</b>`)",
    after: "(u) => Raw(`<b title=\"${escapeHtml(u.name)}\">x</b>`)",
    args: [HOSTILE],
    html: `<b title="${NAME}">x</b>`,
  },
  {
    message: "url, as an element",
    rule: "no-unescaped-data-in-raw",
    says: "Build the tag from its element",
    before: "(u) => Raw(`<img alt=\"\" src=\"${u.url}\">`)",
    after: "(u) => Img().setAlt(\"\").setSrc(u.url)",
    args: [HOSTILE],
    html: /^<img(?=.* src="about:blank")(?=.* alt="")[^>]*>$/,
  },
  {
    message: "url, as a string",
    rule: "no-unescaped-data-in-raw",
    says: "keep the attribute quoted and write escapeHtml(sanitizeUrl(…))",
    before: "(u) => Raw(`<a href=\"${u.url}\">x</a>`)",
    after: "(u) => Raw(`<a href=\"${escapeHtml(sanitizeUrl(u.url))}\">x</a>`)",
    args: [HOSTILE],
    html: '<a href="about:blank">x</a>',
  },
  {
    message: "unquoted",
    rule: "no-unescaped-data-in-raw",
    says: "Build the tag from its element and pass the value to a setter",
    before: "(u) => Raw(`<b title=${u.name}>x</b>`)",
    after: "(u) => B(\"x\").setTitle(u.name)",
    args: [HOSTILE],
    html: `<b title="${NAME}">x</b>`,
  },
  {
    message: "srcdoc",
    rule: "no-unescaped-data-in-raw",
    says: "Build the tag with Iframe() and the document inside it from elements: .setSrcdoc(render(…))",
    before: "(u) => Raw(`<iframe srcdoc=\"<p>${u.name}</p>\"></iframe>`)",
    after: "(u) => Iframe().setSrcdoc(render(P(u.name)))",
    args: [{ name: "<script>x</script>" }],
    html: '<iframe srcdoc="&lt;p&gt;&amp;lt;script&amp;gt;x&amp;lt;/script&amp;gt;&lt;/p&gt;"></iframe>',
  },
  {
    message: "code",
    rule: "no-unescaped-data-in-raw",
    says: "Put the value in a data attribute of an element (.setDataAttrs({ … }))",
    before: "(u) => Raw(`<script>greet('${u.name}')</script>`)",
    after: "(u) => Div(Script(\"greet(document.currentScript.parentElement.dataset.name)\")).setDataAttrs({ name: u.name })",
    args: [HOSTILE],
    html: `<div data-name="${NAME}"><script>greet(document.currentScript.parentElement.dataset.name)</script></div>`,
  },
  {
    message: "json",
    rule: "no-unescaped-data-in-raw",
    says: '${JSON.stringify({ … }).replace(/</g, "\\\\u003c")}',
    before: "(a) => Raw(`<script type=\"application/ld+json\">{\"@type\":\"Article\",\"name\":\"${a.name}\"}</script>`)",
    after: "(a) => Raw(`<script type=\"application/ld+json\">${JSON.stringify({ \"@type\": \"Article\", name: a.name }).replace(/</g, \"\\\\u003c\")}</script>`)",
    args: [{ name: '"</script><script>alert(1)</script>' }],
    html: /^<script type="application\/ld\+json">[^<]*<\/script>$/,
    check: (html, a) => assert.deepStrictEqual(JSON.parse(html.slice(html.indexOf(">") + 1, html.lastIndexOf("<"))), { "@type": "Article", name: a.name }),
  },
  {
    message: "dataInHandler",
    rule: "no-inline-event-handler",
    says: "Put it in a data attribute (.setDataAttrs({ … })) and read it in the handler from this.dataset",
    before: "(u) => Div().addAttribute(\"hx-on:click\", `greet('${u.name}')`)",
    after: "(u) => Div().setDataAttrs({ name: u.name }).addAttribute(\"hx-on:click\", \"greet(this.dataset.name)\")",
    args: [HOSTILE],
    html: `<div data-name="${NAME}" hx-on:click="greet(this.dataset.name)"></div>`,
  },
  {
    message: "missingAlt, decoration",
    rule: "img-requires-alt",
    says: "or .setAlt(\"\")",
    before: "() => Div(Img().setSrc(\"/a.png\"))",
    after: "() => Div(Img().setSrc(\"/a.png\").setAlt(\"\"))",
    html: /^<div><img(?=.* alt="")[^>]*><\/div>$/,
  },
  // .when("", …) runs its callback, so the message has to send the test through Boolean()
  ...[["", "js-field"], ["Too short", "js-field border-danger"], [undefined, "js-field"]].map(([error, classes]) => ({
    message: `conditional, error = ${JSON.stringify(error)}`,
    rule: "no-tailwind-in-raw-class",
    says: "chain .when(Boolean(error), (t) => t.border(\"danger\")) after the .setClasses() call",
    before: "(error) => Div().setClasses([\"js-field\", error && \"border-danger\"])",
    after: "(error) => Div().setClasses([\"js-field\"]).when(Boolean(error), (t) => t.border(\"danger\"))",
    args: [error],
    html: `<div class="${classes}"></div>`,
  })),
  ...[[0, "js-row text-dim"], [2, "js-row font-bold"]].map(([count, classes]) => ({
    message: `conditional, else branch, count = ${count}`,
    rule: "no-tailwind-in-raw-class",
    says: "chain .when(!(count), (t) => t.text(\"dim\"))",
    before: "(count) => Div().setClasses([\"js-row\", count ? \"font-bold\" : \"text-dim\"])",
    after: "(count) => Div().setClasses([\"js-row\"]).when(Boolean(count), (t) => t.font(\"bold\")).when(!(count), (t) => t.text(\"dim\"))",
    args: [count],
    html: `<div class="${classes}"></div>`,
  })),
  // Nested: the second condition reads what the first one narrows
  ...[[null, ""], [{ on: true }, "p-4"], [{ on: false }, "p-2"]].map(([user, classes]) => ({
    message: `conditional, nested, user = ${JSON.stringify(user)}`,
    rule: "no-tailwind-in-raw-class",
    says: "chain .when(Boolean((user) && !(user.on)), (t) => t.p(\"2\"))",
    before: "(user) => Div().setClasses([\"js-user\", user && (user.on ? \"p-4\" : \"p-2\")])",
    after: "(user) => Div().setClasses([\"js-user\"]).when(Boolean((user) && (user.on)), (t) => t.p(\"4\")).when(Boolean((user) && !(user.on)), (t) => t.p(\"2\"))",
    args: [user],
    param: "user: { on: boolean } | null",
    html: `<div class="${`js-user ${classes}`.trim()}"></div>`,
  })),
].concat([
  // What a ternary counts as false and IfThenElse() does not. The callback has the value without the null.
  ...["", "a", null, undefined].map((nick) => ({
    message: `ternary, nick = ${JSON.stringify(nick)}`,
    before: '(nick) => Div(nick ? Span(nick) : P("none"))',
    after: '(nick) => Div(IfThenElse((nick) || null, (value) => Span(value), () => P("none")))',
    args: [nick],
    param: "nick: string | null | undefined",
  })),
  ...[0, NaN, 2].map((count) => ({
    message: `ternary, count = ${count}`,
    before: '(count) => Div(count ? Span(String(count)) : P("none"))',
    after: '(count) => Div(IfThenElse((count) || null, (value) => Span(String(value)), () => P("none")))',
    args: [count],
  })),
  ...[true, false].map((open) => ({
    message: `ternary, open = ${open}`,
    before: '(open) => Div(open ? Span("open") : P("none"))',
    after: '(open) => Div(IfThenElse((open) || null, () => Span("open"), () => P("none")))',
    args: [open],
    param: "open: boolean",
  })),
  // The brackets keep `??` and a nested ternary one condition
  ...[null, "", "a"].map((nick) => ({
    message: `ternary over ??, nick = ${JSON.stringify(nick)}`,
    before: '(nick) => Div(nick ?? "" ? Span("named") : P("none"))',
    after: '(nick) => Div(IfThenElse((nick ?? "") || null, () => Span("named"), () => P("none")))',
    args: [nick],
    param: "nick: string | null",
  })),
].map((c) => ({
  rule: "no-ternary-in-view-builder",
  says: 'write (condition) || null where it can be "", 0 or NaN',
  html: rendered(c.before, ...c.args),
  ...c,
})), [
  {
    message: "classAttribute",
    rule: "no-tailwind-in-raw-class",
    says: "Remove the attribute, chain .p(\"4\") instead, and move any class in it that is not Tailwind to .cssClass()",
    before: "() => Div().addAttribute(\"class\", \"p-4 js-card\")",
    after: "() => Div().p(\"4\").cssClass(\"js-card\")",
    html: '<div class="p-4 js-card"></div>',
  },
]);

// The parameter types of the cases above.
const PARAMS = {
  u: "u: User", a: "a: { name: string }", error: "error: string | undefined", count: "count: number",
};
const typed = (c) => c.after.replace(/^\((\w*)\)/, (_, name) => `(${name && (c.param ?? PARAMS[name])})`);

// `before` and `after` are statements.
const ANCHOR =
  "This A() shows no pointer: a browser gives one to a link with an address (.setHref()), and .nav(), .tab(), .submit(), .fragment() and .fire() set it. " +
  'Add .cursor("pointer") if it can be clicked.';
const statements = [
  {
    rule: "no-ternary-in-view-builder",
    says: "Use IfThenElse(condition, () => …, () => …)",
    before: 'Div(on ? Span("a") : P("b"));',
    after: 'Div(IfThenElse(on, () => Span("a"), () => P("b")));',
  },
  {
    rule: "no-ternary-in-view-builder",
    says: "Use IfThen(condition, () => …)",
    before: 'Div(on ? Span("a") : null);',
    after: 'Div(IfThen(on, () => Span("a")));',
  },
  {
    rule: "no-ternary-in-view-builder",
    says: "Use IfThen(!(condition), () => …)",
    before: 'Div(names.length > 3 ? null : Span("a"));',
    after: 'Div(IfThen(!(names.length > 3), () => Span("a")));',
  },
  {
    rule: "no-ternary-in-view-builder",
    says: "reaches the first callback without the null: (value) => …",
    before: 'Div(maybeUser ? Span(maybeUser.name) : P("none"));',
    after: 'Div(IfThenElse(maybeUser, (value) => Span(value.name), () => P("none")));',
  },
  {
    rule: "no-ternary-in-view-builder",
    says: "Use IfThenElse(condition, () => …, () => …) (or Match on a discriminant)",
    before: 'const view = kind === "a" ? Span("a") : P("b");',
    after: 'const view = Match(kind, { a: () => Span("a"), b: () => P("b") });',
  },
  {
    rule: "no-conditional-in-setclass",
    says: 'Use .when(Boolean(condition), (t) => t.bg("…")) for a Tailwind style',
    before: 'Div().setClass(on ? "bg-black" : "bg-white");',
    after: 'Div().when(Boolean(on), (t) => t.bg("black")).when(!on, (t) => t.bg("white"));',
  },
  {
    rule: "no-conditional-in-setclass",
    says: '.setClasses(["base", condition && "is-open"])',
    before: 'Div().setClass(on ? "js-menu is-open" : "js-menu");',
    after: 'Div().setClasses(["js-menu", on && "is-open"]);',
  },
  {
    rule: "no-dynamic-class-argument",
    says: "Use .when(...) / .whenMatch(...) with one literal call per branch",
    before: "Div().addClass(kind);",
    after: 'Div().when(on, (t) => t.bg("black")).whenMatch(kind, { a: (t) => t.p("4"), b: (t) => t.p("2") });',
  },
  {
    rule: "no-dynamic-class-argument",
    says: ".setStyle(...) for a value known only at run time",
    before: "Div().addClass(`w-[${names.length}px]`);",
    after: "Div().setStyle(`width: ${names.length}px`);",
  },
  {
    rule: "no-dynamic-typed-styling-arg",
    says: "branch with .when()/.whenElse()/.whenMatch() or Match",
    before: 'Div().bg(on ? "black" : "white");',
    after: 'Div().whenElse(on, (t) => t.bg("black"), (t) => t.bg("white"));',
  },
  {
    rule: "no-dynamic-typed-styling-arg",
    says: "use .setStyle() for a value known only at run time",
    before: 'Div().w("px", names.length);',
    after: "Div().setStyle(`width: ${names.length}px`);",
  },
  {
    rule: "no-innerhtml-swap",
    says: 'Use "outerHTML" (or "outerHTML scroll:top")',
    before: 'Div().setHtmx(routes.page({ swap: "innerHTML" }));',
    after: 'Div().setHtmx(routes.page({ swap: "outerHTML" })); Div().setHtmx(routes.page({ swap: "outerHTML scroll:top" }));',
  },
  {
    rule: "no-raw-icon-string",
    says: "build the icon from the typed SVG elements (Svg(), Path(), Circle(), …)",
    before: 'Raw("<svg><path d=\'M0 0\'/></svg>");',
    after: 'Svg(Path().setD("M0 0"), Circle().setR("1"));',
  },
  {
    rule: "no-raw-ids",
    says: "Use defineIds() or createId()",
    before: 'Div().setId("user-list");',
    after: 'Div().setId(ids.userList); Div().setId(createId("user-list"));',
  },
  {
    rule: "no-raw-ids",
    says: "(e.g. ids.userList)",
    before: 'Div().setHtmx(routes.page({ target: "#user-list" }));',
    after: "Div().setHtmx(routes.page({ target: ids.userList }));",
  },
  {
    rule: "no-removed-v4-utilities",
    says: '`.bg("black/50")`',
    before: 'Div().setClass("bg-opacity-50");',
    after: 'Div().bg("black/50");',
  },
  {
    rule: "no-multiple-setclass-in-chain",
    says: "Merge the class lists or use .addClass()",
    before: 'Div().setClass("js-a").setClass("js-b");',
    after: 'Div().setClass("js-a js-b"); Div().setClass("js-a").addClass("js-b");',
  },
  {
    rule: "no-setclass-after-fluent-modifier",
    says: "Move setClass() before fluent modifiers, or use addClass()",
    before: 'Div().p("4").setClass("js-a");',
    after: 'Div().setClass("js-a").p("4"); Div().p("4").addClass("js-a");',
  },
  ...["when(on, ", "apply("].map((call) => ({
    rule: "no-setclass-in-when-apply-callback",
    says: "Use addClass() instead",
    before: `Div().${call}(t) => t.setClass("js-a"));`,
    after: `Div().${call}(t) => t.addClass("js-a"));`,
  })),
  {
    rule: "no-inline-event-handler",
    says: "Use a .behavior() verb, .setCommand() or .setPopovertarget()",
    before: 'Button().addAttribute("onclick", "x()");',
    after:
      'Button().behavior("back"); Button().setCommand("show-modal").setCommandfor(ids.region); Button().setPopovertarget(ids.region); Button().setHtmx(routes.save());',
  },
  {
    rule: "no-tailwind-in-raw-class",
    says: 'Replace with: .border("t", "2")',
    before: 'Div().addClass("border-t-2");',
    after: 'Div().border("t", "2");',
  },
  {
    rule: "no-tailwind-in-raw-class",
    says: "Use .cssProp() for arbitrary CSS",
    before: 'Div().addClass("justify-items-center");',
    after: 'Div().cssProp("justify-items", "center");',
  },
  {
    rule: "no-tailwind-in-raw-class",
    says: '.hover({ ... }) — using the canonical style keys, or cssProp: ["property", "value"] where none fits',
    before: 'Div().addClass("hover:justify-items-center");',
    after: 'Div().hover({ cssProp: ["justify-items", "center"] });',
  },
  {
    rule: "no-tailwind-in-raw-class",
    says: '.variant("open", { ... })',
    before: 'Div().addClass("open:justify-items-center");',
    after: 'Div().variant("open", { cssProp: ["justify-items", "center"] });',
  },
  {
    rule: "no-tailwind-in-cssclass",
    says: 'Replace with: .p("4")',
    before: 'Div().cssClass("p-4");',
    after: 'Div().p("4");',
  },
  {
    rule: "no-tailwind-in-cssclass",
    says: "Move it to the typed methods (or .cssProp() for arbitrary CSS)",
    before: 'Div().cssClass("justify-items-center");',
    after: 'Div().cssProp("justify-items", "center");',
  },
  {
    rule: "prefer-foreach",
    says: "Use ForEach(names, …)",
    before: "Ul(...names.map((n) => Li(n)));",
    after: "Ul(ForEach(names, (n) => Li(n)));",
  },
  {
    rule: "prefer-foreach",
    says: "Use ForEach for Ul's children",
    before: "Ul(...Array.from({ length: 3 }, (_, i) => Li(String(i))));",
    after: "Ul(ForEach(3, (i) => Li(String(i))));",
  },
  {
    rule: "prefer-form-for",
    says: "Use the Form<SchemaType>(f => …) binding",
    before: 'Form(Input("text").setName("name"));',
    after: 'Form<User>((f) => f.input("name", "text"));',
  },
  {
    rule: "prefer-htmx-api",
    says: "Use the HTMX API (hxGet, hxPost, setHtmx)",
    before: 'Div().addAttribute("hx-get", "/users");',
    after: "Div().hxGet(routes.page.resolve()); Div().hxPost(routes.save.resolve()); Div().setHtmx(routes.page());",
  },
  {
    rule: "prefer-htmx-api",
    says: "Use Partial(ids.region, view)",
    before: 'Div("3").addAttribute("hx-swap-oob", "true");',
    after: 'Partial(ids.region, Div("3"));',
  },
  {
    rule: "prefer-match",
    says: "merge them into one Match(kind, { … })",
    before: 'Div(IfThen(kind === "a", () => Span("a")), IfThen(kind === "b", () => P("b")));',
    after: 'Div(Match(kind, { a: () => Span("a"), b: () => P("b") }));',
  },
  {
    rule: "prefer-match",
    says: "use .whenMatch(kind, { … })",
    before: 'Div().when(kind === "a", (t) => t.p("4")).when(kind === "b", (t) => t.p("2"));',
    after: 'Div().whenMatch(kind, { a: (t) => t.p("4"), b: (t) => t.p("2") });',
  },
  {
    rule: "prefer-nav-for-internal-links",
    says: "Use .nav(routes.page())",
    before: 'A("Users").setHref("/users");',
    after: 'A("Users").nav(routes.page()); A("Docs").setHref("https://example.com");',
  },
  {
    rule: "anchor-requires-cursor-pointer",
    says: ANCHOR,
    before: 'A("Users");',
    after: 'A("Users").nav(routes.page()); A("Users").setHref(routes.page.resolve());',
  },
  {
    rule: "anchor-requires-cursor-pointer",
    says: 'Add .cursor("pointer") if it can be clicked',
    before: 'A("Back").behavior("back");',
    after: 'A("Back").behavior("back").cursor("pointer");',
  },
  {
    rule: "prefer-set-method",
    says: 'Use .setTitle("x") instead of .addAttribute("title", "x")',
    before: 'Div().addAttribute("title", "x");',
    after: 'Div().setTitle("x");',
  },
  ...[
    ['Div().addAttribute("aria-label", "x");', "Use .setAria({ label: … })", 'Div().setAria({ label: "x" });'],
    ['Div().addAttribute("data-id", "x");', "Use .setDataAttrs({ … })", 'Div().setDataAttrs({ id: "x" });'],
    ['Div().addAttribute("style", "color: red");', "Use .setStyle(…) / setStyles({ … })", 'Div().setStyle("color: red"); Div().setStyles({ color: "red" });'],
    ['Div().addAttribute("tabindex", "0");', "Use .setTabindex(n)", "Div().setTabindex(0);"],
    ['Iframe().addAttribute("allow", "fullscreen");', "Use .setAllow({ … })", 'Iframe().setAllow({ fullscreen: "*" });'],
    [
      'A("x").addAttribute("href", path);',
      "Use .setHref(routes.page.resolve()) / setHref(externalUrl(…))",
      'A("x").setHref(routes.page.resolve()); A("x").setHref(externalUrl(path));',
    ],
  ].map(([before, says, after]) => ({ rule: "prefer-set-method", says, before, after })),
  {
    rule: "prefer-toggle",
    says: 'use .toggle("disabled", condition)',
    before: 'Button().addAttribute("disabled", "");',
    after: 'Button().toggle("disabled"); Button().toggle("disabled", on);',
  },
  {
    rule: "prefer-unit-overload",
    says: 'Use .minH("px", 44)',
    before: 'Div().minH("[44px]");',
    after: 'Div().minH("px", 44);',
  },
  {
    rule: "prefer-variadic-children",
    says: "Use variadic children Div(a, b)",
    before: 'Div([Span("a"), Span("b")]);',
    after: 'Div(Span("a"), Span("b"));',
  },
  {
    rule: "no-fluent-equivalent-in-setstyle",
    says: 'use .w("px", 44)',
    before: 'Div().setStyle("width: 44px");',
    after: 'Div().w("px", 44);',
  },
];

// Messages that name no fluent-html call, and why the others have no case.
const NO_CASE = {
  "no-conflicting-classes-in-setclass": "names no call",
  "no-duplicate-classes-in-setclass": "names no call",
  "no-empty-setclass": "names no call",
  "no-unnecessary-spaces-in-setclass": "names no call",
  "no-superfluous-view-return-type": "about TypeScript syntax, which the parser here does not read",
  "require-satisfies-variant-object": "about TypeScript syntax, type-checked below",
  "match-subset-default": "needs type information (type-aware.test.js), type-checked below",
};
const alsoTyped = [
  'const styles = { bg: "black" } satisfies VariantStyleObject; Div().hover(styles); Div().hover({ ...styles, p: "4" });',
  'Match(kind, { a: () => Span(), b: () => P() }); Div().whenMatch(kind, { a: (t) => t.p("4"), b: (t) => t.p("2") });',
];

// Rules that write out a call for the value they find: every such call type-checks and, where it stands for a class,
// renders that class.
const DECLARATIONS = [
  "white-space: nowrap", "text-align: center", "cursor: zoom-in", "overflow: clip", "overflow-x: auto", "font-weight: 600", "font-weight: 450",
  "opacity: 0.5", "opacity: 0.33", "opacity: 33%", "z-index: 20", "z-index: 999", "z-index: -1", "aspect-ratio: 16/9", "aspect-ratio: 1.91/1",
  "text-indent: 2em", "vertical-align: middle", "background-blend-mode: multiply", "mix-blend-mode: plus-lighter", "box-shadow: none",
  "box-shadow: inset 0 1px 2px #000", "text-shadow: none", "text-shadow: 0 1px 2px #000", "filter: blur(4px)", "filter: blur(0.5rem)",
  "filter: drop-shadow(0 1px 2px #000)", "backdrop-filter: blur(8px)", "background-attachment: fixed", "background-origin: border-box",
  "background-repeat: round", "background-repeat: no-repeat repeat", "background-clip: text", "background-size: cover", "background-size: 50% auto",
  "background-position: right top", "background-position: right 0.875rem center", "object-position: center top", "object-position: 50% 15%",
  "display: none", "display: inline-grid", "display: contents", "position: sticky", "width: 50%", "height: 100vh", "min-width: 20em", "max-width: 60rem",
  "min-height: 44px", "max-height: 50vh", "top: -4px", "inset: 0px", "gap: 12px", "font-size: 14px", "letter-spacing: 0.05em", "line-height: 24px",
  "text-underline-offset: 4px", "margin: 10px", "padding: 10px",
  // A method to fill in
  "width: auto", "line-height: 1.5", "margin: 0 auto", "padding-top: 4px", "border-radius: 8px", "color: #fff", "border-color: #fff",
];
const CLASSES = (
  "p-4 px-4 mt-2 mx-auto -mt-2 -top-1 -z-10 -translate-x-1/2 -rotate-45 gap-2 gap-x-2 space-y-4 w-1/2 w-[180px] h-screen min-h-screen min-w-0 max-w-sm " +
  "max-h-96 leading-tight text-sm text-center text-white text-black/50 font-bold font-mono border border-2 border-t border-t-2 border-b-0 border-x-4 " +
  "border-t-red-500 border-y-black/50 border-t-[3px] border-dashed border-red-500 rounded rounded-lg rounded-t rounded-t-lg rounded-bl-full rounded-tl-[3px] " +
  "divide-x divide-x-2 divide-black ring ring-2 ring-black inset-ring-1 shadow-md shadow-black/50 opacity-50 bg-black/50 bg-cover bg-linear-to-br " +
  "bg-linear-45 bg-linear-[25deg] bg-conic bg-conic-30 bg-radial-[at_top] from-black to-transparent flex flex-1 flex-col flex-wrap grid grid-cols-2 col-span-2 " +
  "items-center justify-between self-start shrink-0 hidden table table-fixed absolute inset-0 inset-x-0 top-1/2 z-10 overflow-hidden overflow-x-auto " +
  "object-cover aspect-video cursor-pointer select-none pointer-events-none outline-none transition-colors duration-200 ease-in-out animate-spin " +
  "scale-95 rotate-45 translate-x-2 translate-z-4 blur-sm backdrop-blur-sm list-disc whitespace-nowrap truncate line-clamp-2 sr-only stroke-2 fill-none " +
  "scroll-smooth scroll-px-2 decoration-wavy underline-offset-4 text-shadow-md group group/item peer hover:bg-black md:p-4 hover:-translate-y-1 md:-mt-2 " +
  "md:border-t-2 last:border-b-0 hover:rounded-t-lg hover:border-t-black hover:bg-linear-45 md:overflow-x-auto hover:translate-y-2 hover:underline " +
  "data-[state=open]:block sm:hover:p-2 2xl:w-4"
).split(" ");
const ATTRIBUTES = {
  Input: "type=text name=a value=1 placeholder=x min=1 max=3 step=1 step=any pattern=a minlength=1 maxlength=3 autocomplete=email accept=image/* list=x size=3 inputmode=numeric width=3 src=/a alt=x formaction=/x",
  Textarea: "name=a rows=3 cols=3 wrap=hard minlength=1 maxlength=3",
  Select: "name=a size=3",
  Form: "action=/x method=post enctype=multipart/form-data target=_blank name=a rel=noopener",
  A: "href=https://example.com target=_blank rel=noopener download=x hreflang=en type=text/html",
  Img: "src=/a alt=x width=10 loading=lazy srcset=a sizes=1 crossorigin=anonymous",
  Video: "src=/a poster=/b preload=none width=1 loading=lazy",
  Iframe: "src=https://example.com loading=lazy sandbox=allow-scripts name=a",
  Td: "colspan=2 rowspan=2 width=3",
  Th: "colspan=2 scope=col",
  Col: "span=2",
  Li: "value=3",
  Ol: "type=a",
  Progress: "value=1 max=3",
  Meter: "value=1 min=0 max=3",
  Svg: "viewBox=0 xmlns=x width=1 fill=none stroke=red stroke-width=2 stroke-linecap=round fill-rule=evenodd",
  Path: "d=M0 fill=none stroke-linecap=round stroke-dasharray=1 transform=x fill-rule=evenodd",
  Circle: "cx=1 cy=1 r=1",
};

// The element has no setter for these, so nothing is reported.
const UNFIXED = [
  "Input size=3", "Input width=3", "Input src=/a", "Input alt=x", "Input formaction=/x", "Form name=a", "Form rel=noopener",
  "Video loading=lazy", "Td width=3", "Li value=3", "Ol type=a", "Svg stroke-linecap=round", "Svg fill-rule=evenodd",
];

const only = (rule) => ({ [`fluent-html/${rule}`]: 2 });
const parserOptions = { ecmaVersion: 2020, sourceType: "module" };
const written = [];
for (const declaration of DECLARATIONS) {
  const [report] = linter.verify(`Div().setStyle(${JSON.stringify(declaration)})`, { parserOptions, rules: only("no-fluent-equivalent-in-setstyle") });
  const call = /— use (.*?)\. Reserve/.exec(report.message)[1];
  // `.w(…)` and `.bg(…) with a theme token` leave the value open, so only the method can be checked.
  written.push({ label: declaration, code: call.includes("…") ? `Div()${/^\.\w+/.exec(call)[0]};` : `Div()${call};` });
}
for (const className of CLASSES) {
  const code = linter.verifyAndFix(`Div().addClass("${className}");`, { parserOptions, rules: only("no-tailwind-in-raw-class") }).output;
  written.push({ label: className, code, className });
}
const unfixed = [];
for (const [element, pairs] of Object.entries(ATTRIBUTES)) {
  for (const pair of pairs.split(" ")) {
    const at = pair.indexOf("=");
    const code = `${element}().addAttribute("${pair.slice(0, at)}", "${pair.slice(at + 1)}");`;
    const fixed = linter.verifyAndFix(code, { parserOptions, rules: only("prefer-set-method") }).output;
    if (fixed === code) unfixed.push(`${element} ${pair}`);
    written.push({ label: `${element} ${pair}`, code: fixed });
  }
}
for (const method of UNIT_METHODS) {
  const code = linter.verifyAndFix(`Div().${method}("[3px]");`, { parserOptions, rules: only("prefer-unit-overload") }).output;
  written.push({ label: `${method} in px`, code, expect: `Div().${method}("px", 3);` });
}

assert.deepStrictEqual(unfixed, UNFIXED);

const errorsOf = typeErrors([
  ...cases.map((c) => `(${typed(c)});`),
  ...statements.map((c) => c.after),
  ...alsoTyped,
  ...written.map((c) => c.code),
]);
let next = 0;
let failed = 0;
const reported = new Set();

function attempt(label, check) {
  const errors = errorsOf[next++];
  try {
    assert.deepStrictEqual(errors, [], "what it says does not compile");
    check?.();
  } catch (e) {
    failed++;
    console.log(`❌ ${label}: ${e.message}`);
  }
}

function follow(c, before, after) {
  const reports = lint(before).filter((m) => m.ruleId === `fluent-html/${c.rule}`);
  for (const m of reports) reported.add(`${c.rule}/${m.messageId}`);
  assert(reports.some((m) => m.message.includes(c.says)), `the message does not say: ${c.says}\n${reports.map((m) => m.message).join("\n")}`);
  assert.deepStrictEqual(lint(after).map((m) => `${m.ruleId ?? "parse"}: ${m.message}`), []);
}

for (const c of cases) {
  attempt(c.message, () => {
    follow(c, `const V = ${c.before};`, `const V = ${c.after};`);
    const html = rendered(c.after, ...(c.args ?? []));
    if (c.html instanceof RegExp) assert.match(html, c.html);
    else assert.strictEqual(html, c.html);
    c.check?.(html, ...c.args);
  });
}
for (const c of statements) {
  // The default parser does not read Form<User>.
  attempt(`${c.rule}: ${c.says}`, () => follow(c, c.before, c.after.replace("<User>", "")));
}
for (const code of alsoTyped) attempt(code);
for (const c of written) {
  attempt(`${c.label} → ${c.code}`, () => {
    if (c.expect) assert.strictEqual(c.code, c.expect);
    if (c.className) {
      assert(!c.code.includes("addClass"), "no fluent call for it");
      const html = rendered(c.code.replace(/;$/, ""));
      assert.strictEqual(/class="([^"]*)"/.exec(html)[1], c.className);
    }
  });
}

// A fix changes how a class is written, not which classes the element ends up with.
let combined = 0;
for (const rule of ["no-tailwind-in-raw-class", "no-known-modifiers-in-setclass"]) {
  for (const start of ["Div()", 'Div().setId("a")', 'Div().p("8")', 'Div().addClass("js-old")']) {
    for (const [i, className] of CLASSES.entries()) {
      const other = CLASSES[(i * 7 + 3) % CLASSES.length];
      for (const list of [className, `js-card ${className}`, `${className} js-card ${other}`]) {
        for (const call of ["setClass", "addClass"]) {
          const code = `${start}.${call}("${list}")`;
          const { output } = linter.verifyAndFix(code, { parserOptions, rules: only(rule) });
          const [before, after] = [code, output].map((c) => /class="([^"]*)"/.exec(rendered(c))[1].split(" ").sort().join(" "));
          combined++;
          if (before === after) continue;
          failed++;
          console.log(`❌ ${rule}: ${code} → ${output} renders ${after}`);
        }
      }
    }
  }
}

for (const id of Object.keys(rules)) {
  const rule = id.slice("fluent-html/".length);
  for (const messageId of Object.keys(plugin.rules[rule].meta.messages)) {
    // The text on an editor's suggestion, not a report
    if (rule in NO_CASE || messageId.startsWith("suggest") || reported.has(`${rule}/${messageId}`)) continue;
    failed++;
    console.log(`❌ ${rule}/${messageId} has no case here`);
  }
}
console.log(`[follow-message] ${cases.length + statements.length} messages followed, ${written.length} written calls checked, ${combined} fixes rendered, ${failed} failed`);
if (failed > 0) process.exit(1);
