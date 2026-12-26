# eslint-plugin-fluent-html

ESLint plugin for [fluent-html](https://github.com/JT-Digital-d-o-o/fluent-html) that blocks Tailwind-in-raw-class-string styling and autofixes it to the typed fluent surface.

## The Problem

When using fluent-html's fluent-styling API, calling `.setClass()` can override styles set by dedicated methods:

```typescript
// This is problematic:
Div()
  .bg("green-700")          // Sets bg-green-700
  .p("4")                   // Sets p-4
  .setClass("bg-red-500")   // Overwrites everything! Only bg-red-500 remains
```

The `.setClass()` method **replaces** all classes, while dedicated methods like `.bg()`, `.p()`, etc., **append** classes safely.

## The Solution

This ESLint plugin warns you when raw class strings carry Tailwind utilities that have dedicated methods, and can **automatically fix** them:

```typescript
// ❌ Error: Tailwind utilities in a raw class string
Div().setClass("bg-red-500 p-4")

// ✅ Auto-fixed to:
Div().bg("red-500").p("4")

// ✅ Variants are typed style objects — never raw "hover:…"/"md:…" strings
Div()
  .bg("red-500")
  .p("4")
  .hover({ bg: "red-600" })
```

### Auto-Fix

Run ESLint with `--fix` to automatically convert `.setClass()` calls to fluent-styling methods:

```bash
# Fix all files
npx eslint --fix src/

# Preview fixes without applying
npx eslint src/
```

**Before:**
```typescript
Div().setClass("bg-red-500 p-4 flex justify-center items-center rounded-lg shadow-md")
```

**After `--fix`:**
```typescript
Div().bg("red-500").p("4").flex().justify("center").items("center").rounded("lg").shadow("md")
```

Mixed classes (some convertible, some not) are also handled:
```typescript
// Before
Div().setClass("bg-red-500 my-custom-class p-4")

// After --fix
Div().setClass("my-custom-class").bg("red-500").p("4")
```

`.setClass()` is only fixed on an element that shows it has no classes yet. After an earlier `.p()`, `.nav()` or `.apply()`, on a variable or on your own component, it drops classes that the typed calls would keep, so there it is reported without a fix.

## Installation

```bash
npm install --save-dev eslint-plugin-fluent-html
```

Since v2.0.0 the plugin declares `fluent-html` (>= 8.3.0) as a **peer dependency**: the raw-class fix tables (`no-tailwind-in-raw-class`, and the deprecated `no-known-modifiers-in-setclass`) are derived from `fluent-html/class-vocab` at rule-load, so they can never drift from the library's actual styling vocabulary. Your app already depends on `fluent-html`, so normally there is nothing to install — but linting must run on **Node >= 20.19** (the lib ships ESM; the plugin loads it via `require(esm)`). Only those rules need the peer; every other rule works without it.

## Usage

### Flat Config (ESLint 9+)

```javascript
// eslint.config.js
import fluentHtml from "eslint-plugin-fluent-html";

export default [
  {
    plugins: {
      "fluent-html": fluentHtml
    },
    rules: {
      "fluent-html/no-tailwind-in-raw-class": "error"
    }
  }
];
```

### Legacy Config (ESLint 8 and below)

```javascript
// .eslintrc.js
module.exports = {
  plugins: ["fluent-html"],
  extends: ["plugin:fluent-html/recommended"],
};
```

Or configure manually:

```javascript
// .eslintrc.js
module.exports = {
  plugins: ["fluent-html"],
  rules: {
    "fluent-html/no-tailwind-in-raw-class": "error",
  },
};
```

## Rules

All rules are included in the `recommended` preset at the severity shown. 🔧 = auto-fixable.

| Rule | Recommended | What it does |
|------|:-----------:|--------------|
| `no-tailwind-in-raw-class` 🔧 | error | **(v3)** Tailwind utilities in `.addClass()`/`.setClass()`/`.setClasses()` literals, conditional `setClasses` entries and `.addAttribute("class", …)` — prefix-anchored against the derived vocab tables + the generated Tailwind root list; autofixes to the fluent chain incl. variant style objects for variant tokens (`hover:bg-blue-600` → `.hover({ bg: "blue-600" })`, nested heads as nested keys). A class of a utility with no method (`justify-items-center`) is reported without a fix |
| `no-dynamic-class-argument` | error | **(v3)** Non-literal arg to `.addClass()`/`.setClass()`/`.cssClass()` — invisible to the safelist extractor; use `.when()`/`.whenMatch()` with one literal per branch, or `.setStyle()` for a value known only at run time |
| `no-tailwind-in-cssclass` 🔧 | error | **(v3)** Tailwind-shaped token inside `.cssClass()` (the non-Tailwind intent marker) — keeps the sanctioned hatch clean |
| `require-satisfies-variant-object` | error | **(v4)** Extracted variant style objects (passed by name or spread into `.hover({…})`/`.variant()`) must pin their declaration with `satisfies VariantStyleObject` — excess-property key spell-checking doesn't reach through a plain variable |
| `no-dynamic-typed-styling-arg` | error | **(v4.1)** Non-literal argument into any of the 159 *typed* styling methods (`.bg(color)`, `.w("px", width)`, ternaries included) — the safelist extractor fails the css build on it; inline the literal, branch with `.when()`/`.whenElse()`/`.whenMatch()`, or use `.setStyle()` for a value known only at run time |
| `match-subset-default` | error | **(v4.1)** Type-aware: `Match`/`whenMatch` over a finite literal union or enum carrying a default that hides a strict subset — missing members reported by name (numeric enums by member name); a default over full coverage is unreachable. No-ops without type-aware parser services |
| `prefer-match` 💡 | warn | **(v4.1)** 2+ sibling `IfThen` calls (or chained `.when` links) dispatching on one discriminant — suggests merging into `Match(x, "prop", {…})` / `.whenMatch(x, {…})` |
| `no-unescaped-data-in-raw` | error | **(v4.3)** A run-time value interpolated directly into `Raw()` markup without `escapeHtml()`. Direct interpolation only: no report does not mean the markup is safe. Lint with type information; without it, set this rule to `warn` |
| `no-inline-event-handler` | error | **(v4.3)** `on*` attributes (fluent-html throws on them), and a run-time value written into the code of an `hx-on` handler |
| `img-requires-alt` | warn | **(v4.3)** `Img()` with no alt text; `.setAlt("")` for a decorative image |
| `no-known-modifiers-in-setclass` 🔧 | — | **Deprecated** — superseded by `no-tailwind-in-raw-class`; no longer in the recommended preset |
| `no-unnecessary-spaces-in-setclass` 🔧 | warn | Extra whitespace in a class string |
| `no-duplicate-classes-in-setclass` 🔧 | warn | A class repeated in the same `.setClass()` |
| `no-conflicting-classes-in-setclass` | warn | Mutually-exclusive classes in one `.setClass()` (incl. v4 gradient families) |
| `no-empty-setclass` 🔧 | warn | `.setClass("")` / no-op class calls |
| `no-multiple-setclass-in-chain` | error | More than one `.setClass()` in a chain (the later clobbers the earlier) |
| `no-setclass-after-fluent-modifier` | error | `.setClass()` after a fluent modifier (`.p()`, `.hover()`, …) silently drops it |
| `no-setclass-in-when-apply-callback` | error | `.setClass()` inside a `.when()`/`.apply()` callback |
| `prefer-variadic-children` 🔧 | warn | Pass children variadically, not as an array (`Div(a, b)`, not `Div([a, b])`) |
| `prefer-foreach` 🔧 | warn | `.map()` as element children → `ForEach` (`Div(...xs.map(Row))` / `Div(xs.map(Row))` → `Div(ForEach(xs, Row))`) |
| `no-conditional-in-setclass` | warn | Ternaries/conditionals embedded in a class string |
| `no-innerhtml-swap` 🔧 | error | `innerHTML`/`outerHTML` swaps — prefer `outerMorph` |
| `prefer-set-method` 🔧 | warn | `addAttribute("type", …)` → `.setType(…)`; flags `aria-*`/`data-*`/`style`/`role`/`title`/`tabindex`. An attribute the element has no setter for (`loading` on `Video()`) is not reported |
| `prefer-toggle` 🔧 | warn | **(v6)** boolean `addAttribute("disabled", …)` → `.toggle("disabled")` |
| `no-raw-ids` | warn | Hardcoded id strings — use `defineIds`/`createId` |
| `no-ternary-in-view-builder` | warn | Ternaries in view builders — prefer `IfThenElse`/`IfThen`/`Match`. They count only `false`, `null` and `undefined` as false, so a condition that can be `""`, `0` or `NaN` becomes `(condition) \|\| null` |
| `no-superfluous-view-return-type` 🔧 | warn | Redundant `: View` return annotations |
| `anchor-requires-cursor-pointer` 🔧 | warn | An `A()` with no address (`.setHref()`) and no click verb (`.nav()`, `.tab()`, `.submit()`, `.fragment()`, `.fire()`) shows no pointer: add `.cursor("pointer")` |
| `prefer-unit-overload` 🔧 | warn | `.w("[180px]")` → `.w("px", 180)` |
| `prefer-htmx-api` | warn | Raw `hx-*` attributes → the typed HTMX API, `hx-swap-oob` → `Partial()`. A lone `hx-preserve` or `hx-boost` is not reported |
| `prefer-form-for` | warn | Untyped form fields → the typed `Form<T>` binding. File inputs are not reported |
| `no-removed-v4-utilities` | error | **(v6)** Tailwind v3 utilities removed in v4 (`*-opacity-*`, `bg-gradient-*`, …) |
| `no-raw-icon-string` | warn | **(v6)** `Raw("<svg…>")` icon injection → the typed SVG builders |
| `no-fluent-equivalent-in-setstyle` | warn | Static CSS in `setStyle`/`addStyle`/`setStyles` that a fluent method already covers (`width:44px` → `.w("px", 44)`) |

## Rule set: escape-hatch closure (v3)

Three error-level rules close the raw-class-string hole around the typed styling surface. Every dead end states its fix inline:

```
'grid-cols-1 sm:grid-cols-2' in .addClass() bypasses the typed surface.
Replace with: .gridCols("1").sm({ gridCols: "2" }). [autofix]

.addClass(colors) is invisible to the safelist extractor — styles can silently
disappear in production. Use .when(...) / .whenMatch(...) with one literal call per
branch, or .setStyle(...) for a value known only at run time.
```

- **`no-tailwind-in-raw-class`** — flags a token when the derived fix table maps it, when it carries a known variant head (`hover:`, `sm:`, `[&>li]:`, …), or when it is Tailwind-shaped **and** its root is in the generated Tailwind root list (from the lib's pinned Tailwind design system). Matching is prefix-anchored, never a bare shape regex — `sidebar-backdrop`, `entry-row`, `hamburger-line` are never flagged. When every flagged token is mappable the whole call autofixes to the fluent chain, folding variant tokens into variant style objects (tier-1 methods or `.variant()`).
- **`no-dynamic-class-argument`** — non-literal args to `addClass`/`setClass`/`cssClass` (variables, ternaries, interpolated templates) are errors: the extractor records literals only, so computed classes can vanish from the production safelist with zero build signal.
- **`no-tailwind-in-cssclass`** — `.cssClass()` (fluent-html ≥6.8.0) marks legitimately non-Tailwind classes; a Tailwind utility inside it is mis-filed and autofixes back to the typed surface.

## Rule set: control flow & exhaustiveness (v4.1)

Two correction classes that survived every earlier tool tier, plus the shipped-P1 exhaustiveness gap:

- **`prefer-match`** (warn, 💡 suggestions) — two or more sibling `IfThen` calls whose conditions are `x.prop === literal` on the same discriminant (or a bare identifier) are a hand-rolled, non-exhaustive `Match`; consecutive `.when(x === lit, …)` links are a hand-rolled `.whenMatch`. **Suggestion-only, never an autofix**: the IfThen chain's implicit render-nothing fall-through means the merged `Match` only compiles if the chain was exhaustive — which a syntactic rule can't see — and fleet history shows autofix sweeps introducing bugs twice. Applying the suggestion emits `Match` *without* a default; if cases are missing, TypeScript names them, which is the intended end state. No suggestion is offered (report only) when the calls aren't consecutive siblings (merging would reorder the DOM), when literals repeat (both branches render today), or when a branch isn't a zero-param function.
- **`no-dynamic-typed-styling-arg`** (error) — the typed-surface twin of `no-dynamic-class-argument`. The target set is the derived vocab (159 methods on the 8.0.0 surface; `scripts/gen-vocab.mjs`, drift-pinned), so it tracks the library release. Flags identifiers, calls, member lookups, interpolated templates, spreads — and **ternaries even when both branches are literals**: the extractor resolves literals only (`anything else (variable, ternary, call) → unresolved`), so `cond ? "a" : "b"` still fails the css build; branch with `.when()`/`.whenElse()`/`.whenMatch()` instead. Unit overloads with literal args (`.w("px", 180)`) and static templates never flag. To keep generic names (`from`, `fill`, `relative`, `select`, `to`, …) from firing on non-fluent code, a call must show fluent evidence: an element-constructor root (`Div()…`); a Tag-callback context (`.when()`/`.whenElse()`/`.apply()` callback param, a `.whenMatch()` case-object branch or default, or a `Styler`/`StylerFor`-annotated declaration); or a chain rooted at a **function parameter** carrying a second typed link and a fluent-token-shaped string literal (no whitespace, no leading `#`/`.`). Module-object chains never qualify — `d3.select("#chart").transition().duration(d)`, `knex.select("id").from(t)`, `gsap.timeline().to(".box", …)`, `sharp(img).rotate().resize(w, h)` are all inert (selector strings aren't tokens, and `d3`/`knex`/`gsap` are never parameters of an enclosing function). Two shapes deliberately escape to the extractor's build-time error: a bare unannotated one-link styler (`(t) => t.bg(color)`) and a chain on a Tag-holding variable (`const b = Span(); b.bg(color)`).
- **`match-subset-default`** (error) — the plugin's **first type-aware rule**. On `Match(x, cases, default)`, `Match(x, "key", cases, default)`, and `.whenMatch(x, cases, default)` it resolves the discriminant's type through the TypeScript checker; if it is a finite union of string/number literals (incl. enums) and the cases cover a strict subset, the default silently absorbs the missing members — reported **by name** (numeric enum members report `PENDING`, not `0`). Cases covering every member make the default unreachable (delete it so a new member becomes a compile error). Requires type-aware linting (`parserOptions.project` / `projectService`); without a program the rule is a graceful no-op, and `typescript` is an optional peer. Bails on open `string`/`number`, type parameters, unions with non-literal members, and cases objects with computed or spread keys. `MatchValue(value, cases, default)` carries the same hazard but is deferred: the value-level fallback (`MatchValue(trend, { up: "↑", down: "↓" }, "→")`) is a taught intentional-subset idiom, so flagging it needs its own severity decision.

## Rule set: markup, handlers and images (v4.3)

Syntactic rules for mistakes no type refuses. None is autofixed: each fix needs to know what the value is.

```typescript
Raw(`<b>${user.name}</b>`)                       // ❌ HTML in the name becomes part of the page
B(user.name)                                     // ✅ elements escape their text
Raw(`<b>${escapeHtml(user.name)}</b>`)           // ✅ when it has to stay a string

Button("Pick").addAttribute("hx-on:click", `pick('${user.name}')`)                             // ❌ the name runs as JavaScript
Button("Pick").setDataAttrs({ name: user.name }).addAttribute("hx-on:click", "pick(this.dataset.name)")   // ✅

Img().setSrc(photo.src)                          // ❌ no alt text
Img().setSrc(photo.src).setAlt(photo.caption)    // ✅
Img().setSrc("/divider.svg").setAlt("")          // ✅ decoration
```

- **`no-unescaped-data-in-raw`** catches direct interpolation only, and **no report does not mean the markup is safe**. A run-time value here is a parameter, a member of one, or a member of an awaited local or of a local computed from those.
  - **Not seen:** a value behind `.replace()` or any other call, which counts as escaped; `JSON.stringify()` inside a `<script>`; a string built with `+=`; an array filled with `push()` and joined later, or a `reduce()`; a value or markup from an imported function; a local read from a plain call (`const user = currentUser()`), or an awaited value used whole (`const name = await getName()`); a value handed bare to a helper of the same file (`wrap(user.name)`), since the caller may have rendered or escaped it; `user["name"]`, `user.names[0]` and `this.name`; `[first, last].join(" ")`; a tagged template; `new RawString(…)`. The list is not complete.
  - **Skipped on purpose:** a value passed whole (`Raw(article.html)`), anything inside `<style>`, a number, and a value named as markup, a class or a size (`iconSvg`, `className`, `box.width`). Inside a tag, names ending in `html`, `path`, `script` or `id` are skipped too. In JavaScript and JSON no name is skipped.
  - **With type information**, numbers and closed literal unions from imported types drop out. Without it an imported number is reported, so set the rule to `warn` there.
- **`no-inline-event-handler`**: a static `hx-on` handler and a handler a component takes from its caller are not reported.
- **`img-requires-alt`**: an image held in a variable is skipped, since the alt may be set on it later.

## Rule: `no-known-modifiers-in-setclass` (deprecated)

Warns when `.setClass()` is called with Tailwind classes that have dedicated fluent-styling methods. **This rule is auto-fixable.**

### Detected Patterns

The fix tables are **derived from `fluent-html/class-vocab` at rule-load** (~1ms, once per lint run): closed keyword lists (`values.literals` rows) become exact matches through the row's own emit function, emit shapes become prefix patterns, and a small hand-kept residue disambiguates shared prefixes by value shape (`border-2` width vs `border-red-500` color, `text-center` alignment vs `text-white` color vs `text-sm` size). A new styling method in the library is picked up by the linter automatically on upgrade.

Representative examples of the ~600 derived patterns:

| Pattern | Suggested Method |
|---------|-----------------|
| `p-*` | `.p()` |
| `px-*`, `py-*`, `pt-*`, etc. | `.px()`, `.py()`, `.pt()`, … |
| `m-*` | `.m()` |
| `mx-*`, `my-*`, `mt-*`, etc. | `.mx()`, `.my()`, `.mt()`, … |
| `bg-*` | `.bg()` |
| `text-*` (color, size, alignment, wrap) | `.text()` |
| `font-bold`, `font-semibold`, `font-mono`, etc. | `.font()` |
| `w-*`, `h-*` | `.w()`, `.h()` |
| `max-w-*`, `min-w-*` | `.maxW()`, `.minW()` |
| `flex`, `flex-1`, `flex-col`, `flex-wrap` | `.flex()` |
| `justify-*`, `items-*` | `.justify()`, `.items()` |
| `gap-*` | `.gap()` |
| `grid`, `grid-cols-*` | `.grid()`, `.gridCols()` |
| `border`, `border-*` (width, style, color) | `.border()` |
| `rounded`, `rounded-*` | `.rounded()` |
| `shadow`, `shadow-*` | `.shadow()` |
| `relative`, `absolute`, `fixed`, etc. | `.relative()`, `.absolute()`, `.fixed()` |
| `z-*`, `opacity-*`, `cursor-*` | `.z()`, `.opacity()`, `.cursor()` |
| `overflow-*` | `.overflow()` |

### Examples

#### ❌ Incorrect

```typescript
// Will trigger warnings
Div().setClass("bg-red-500")
Div().setClass("p-4 m-2")
Div().setClass("flex justify-center items-center")
Div().setClass("text-xl font-bold text-center")
```

#### ✅ Correct

```typescript
// Use dedicated methods
Div().bg("red-500")
Div().p("4").m("2")
Div().flex().justify("center").items("center")
Div().text("xl").font("bold").text("center")

// Variants as style objects — the autofix folds "hover:bg-red-600" into this form
Div()
  .bg("red-500")
  .hover({ bg: "red-600" })
  .focus({ ring: "2" })

// Non-Tailwind classes (JS hooks, third-party widgets) use the intent marker
Div().cssClass("js-map-container")
```

## Escape hatches — where each raw need goes

- **Base styles** → dedicated methods (`.bg()`, `.p()`, …); **variants** → typed style objects (`.hover({…})`, `.md({…})`, `.variant()`)
- **Arbitrary value of a covered utility** → bracket arm or unit overload: `.text("[13px]")`, `.w("px", 180)`
- **CSS property with no Tailwind utility** → `.cssProp("mask-repeat", "no-repeat")`
- **Legit non-Tailwind class** → `.cssClass("js-hook")` (`no-tailwind-in-cssclass` guards against mis-filed utilities)
- **Runtime-computed style value** → `.setStyle(...)`

Raw Tailwind in `.setClass()`/`.addClass()`/`.cssClass()` is an **error** under the recommended preset (`no-tailwind-in-raw-class`), and non-literal class arguments are blocked by `no-dynamic-class-argument`.

## Configuration

### Severity Levels

```javascript
// Error (blocks build)
"fluent-html/no-tailwind-in-raw-class": "error"

// Warning (shows warning but doesn't block)
"fluent-html/no-tailwind-in-raw-class": "warn"

// Disabled
"fluent-html/no-known-modifiers-in-setclass": "off"
```

## Rule: `no-fluent-equivalent-in-setstyle`

Flags static CSS declarations inside `.setStyle("…")` / `.addStyle("…")` / `.setStyles({…})` that the fluent API already expresses — inline styles are reserved for CSS with no fluent or token equivalent.

**Flagged:** static sizing/spacing/position (`width`, `height`, `min/max-*`, `top/right/bottom/left`, `inset`, `gap`, `margin`, `padding`), typography (`font-size`, `line-height`, `letter-spacing`, `font-weight`, `text-align`, `white-space`), `border-radius`, `z-index`, `opacity`, `cursor`, `overflow`, `display`/`position` keywords, static `aspect-ratio` (`16/9` → `.aspect("16/9")`, decimals → `.aspect("[1.91/1]")`), `background-size` (`cover` → `.bg("cover")`, lengths → `.bg("[length:50%_auto]")`), `background-position` (`right top` → `.bg("top-right")`, other values → `.bg("[position:right_0.875rem_center]")`), `text-shadow` and `box-shadow` (`none` → `.textShadow("none")` / `.shadow("none")`, a static shadow → `.textShadow("[0_1px_2px_#000]")` / `.shadow("[inset_0_1px_2px_#000]")`), `mix-blend-mode` and `background-blend-mode` (`multiply` → `.mixBlend("multiply")` / `.bgBlend("multiply")`), `text-indent` and `vertical-align` (no typed method, so `2em` → `.cssProp("text-indent", "2em")`, `middle` → `.cssProp("vertical-align", "middle")`), a lone `backdrop-filter: blur()` (`8px` → `.backdropBlur("sm")`, off-scale → `.backdropBlur("[6px]")`, the `-webkit-` twin too), a lone `filter: blur()` or `filter: drop-shadow()` (`blur(16px)` → `.blur("lg")`, `drop-shadow(0 1px 2px #000)` → `.dropShadow("[0_1px_2px_#000]")`), `background-repeat`, `background-clip`, `background-attachment` and `background-origin` keywords (`no-repeat` → `.bg("no-repeat")`, `text` → `.bg("clip-text")`, `fixed` → `.bg("fixed")`, `content-box` → `.bg("origin-content")`), `object-position` (`center top` → `.object("top")`, other values → `.object("[50%_15%]")`), and plain colors (hex / `white` / `black` / `transparent`) on `color`/`background`/`background-color`/`border-color`.

**Never flagged (the legitimate escape hatch):**
- Interpolated values — `` setStyle(`width: ${progress}%`) ``; in a mixed template literal only the declarations touching an expression are skipped, static ones are still checked
- Functional values (anything containing `(`) — `linear-gradient()`, `rgba()`, `color-mix()`, `clamp()`, `calc()`, `var()`, `url()`; the one exception is a single static `blur()` / `drop-shadow()` in `filter` or `backdrop-filter`
- Properties with no fluent equivalent — chained filters (`blur(8px) saturate(1.5)`), other filter functions, …

**Options:** `{ ignoredProperties: ["width", …] }` skips the listed CSS properties.

Email views should disable the rule wholesale via a config override (`files: ["src/infra/email/**"]`) — email clients require inline CSS, so `setStyles` is correct there.

## License

ISC
