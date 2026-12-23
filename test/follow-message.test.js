// Follows each message to the letter: the code it reports, the code after doing what it says, and what the second
// renders on the installed fluent-html. The rewritten code must also lint clean under every recommended rule.

const assert = require("assert");
const path = require("path");
const ts = require("typescript");
const { Linter } = require("eslint");
const fluent = require("fluent-html");
const plugin = require("../dist/index");

const linter = new Linter();
linter.defineRules(Object.fromEntries(Object.entries(plugin.rules).map(([id, rule]) => [`fluent-html/${id}`, rule])));
const rules = plugin.configs.recommended.rules;

function lint(code) {
  return linter.verify(code, { parserOptions: { ecmaVersion: 2020, sourceType: "module" }, rules });
}

function rendered(code, ...args) {
  const view = new Function(...Object.keys(fluent), `return (${code});`)(...Object.values(fluent));
  return fluent.render(view(...args));
}

function typeErrors(code) {
  const file = path.join(__dirname, "follow-message.virtual.ts");
  const options = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, types: [] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  const text = `import { Div } from "fluent-html";\nexport const V = ${code};\n`;
  host.fileExists = (name) => name === file || fileExists(name);
  host.getSourceFile = (name, ...rest) => (name === file ? ts.createSourceFile(name, text, ...rest) : getSourceFile(name, ...rest));
  return ts.getPreEmitDiagnostics(ts.createProgram([file], options, host)).map((d) => `TS${d.code}`);
}

// The check itself has to see what it is for: two Boolean() calls do not narrow.
assert.deepStrictEqual(
  typeErrors('(user: { on: boolean } | null) => Div().when(Boolean(user) && Boolean(user.on), (t) => t.p("4"))'),
  ["TS18047"],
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
  {
    message: "classAttribute",
    rule: "no-tailwind-in-raw-class",
    says: "Remove the attribute, chain .p(\"4\") instead, and move any class in it that is not Tailwind to .cssClass()",
    before: "() => Div().addAttribute(\"class\", \"p-4 js-card\")",
    after: "() => Div().p(\"4\").cssClass(\"js-card\")",
    html: '<div class="p-4 js-card"></div>',
  },
];

let failed = 0;
for (const c of cases) {
  try {
    const reports = lint(`const V = ${c.before};`).filter((m) => m.ruleId === `fluent-html/${c.rule}`);
    assert(reports.some((m) => m.message.includes(c.says)), `the message does not say: ${c.says}\n${reports.map((m) => m.message).join("\n")}`);
    assert.deepStrictEqual(lint(`const V = ${c.after};`).map((m) => `${m.ruleId ?? "parse"}: ${m.message}`), []);
    const html = rendered(c.after, ...(c.args ?? []));
    if (c.html instanceof RegExp) assert.match(html, c.html);
    else assert.strictEqual(html, c.html);
    c.check?.(html, ...c.args);
    if (c.param) assert.deepStrictEqual(typeErrors(c.after.replace(/^\(\w+\)/, `(${c.param})`)), []);
  } catch (e) {
    failed++;
    console.log(`❌ ${c.message}: ${e.message}`);
  }
}
console.log(`[follow-message] ${cases.length - failed} of ${cases.length} messages hold when followed to the letter`);
if (failed > 0) process.exit(1);
