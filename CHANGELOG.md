# Changelog

All notable changes to `eslint-plugin-fluent-html` are documented here.

## [4.3.0] - 2026-12-27 - Unescaped data, inline handlers, missing alt text, and advice that compiles

Three new rules, none autofixed, and two existing rules that see more. The existing rules stop reporting right code, their messages name only code that compiles, and the class autofix no longer loses classes.

**Upgrading:**

- **fluent-html 8.3.0 comes with it**, and an app that commits the behaviors asset has to rebuild it (`npm run behaviors:build` in template apps), or it does not boot.
- **A config that lists its rules itself** has to add the three new ones.
- `no-unescaped-data-in-raw` and `no-inline-event-handler` are errors in `recommended`, and so is `no-tailwind-in-raw-class`, which now also reads conditional `setClasses` entries and the `class` attribute: an app that lints with `recommended` can fail on new findings. `img-requires-alt` and `no-fluent-equivalent-in-setstyle`, which now reads `.addStyle()`, are warnings.
- **Disable comments for right code can go.** `anchor-requires-cursor-pointer`, `prefer-form-for`, `prefer-set-method` and `prefer-htmx-api` report less (below). ESLint 9 and newer warns about a disable comment that hides nothing, so with `--max-warnings=0` the comments have to go; `eslint --fix` removes them.
- **`eslint --fix` writes other code than 4.2.0** for `.setClass()` with a class to keep, border sides, rounded corners, negatives and gradient angles (below).

### 📦 Packaging

- **`fluent-html` peer floor raised to `>=8.3.0`**: fixes such as `min-h-44` → `.minH("44")`, `min-w-24` → `.minW("24")`, `max-w-3xs` → `.maxW("3xs")`, `leading-6` → `.leading("6")`, `border-1` → `.border("1")`, `max-md:p-2` → `.variant("max-md", { p: "2" })` and `aria-invalid:p-2` → `.variant("aria-invalid", { p: "2" })` are type errors on 8.2.

### ✨ Added

- **`no-unescaped-data-in-raw`** reports a run-time value interpolated directly into the markup of `Raw()`: ``Raw(`<b>${user.name}</b>`)``. It follows a local const, a `.map(…).join("")` and a function of the same file to the place the value enters the markup, and has its own message where `escapeHtml()` is not enough: a URL attribute, an unquoted attribute, `srcdoc`, JavaScript and JSON-LD. **No report does not mean the markup is safe.** It does not see a value behind `.replace()` or another call, `JSON.stringify()` in a script, a string built with `+=`, `push()` or `reduce()`, a value handed bare to a helper of the file, or markup built by an imported function. The README lists more. With type information it also drops numbers and closed literal unions that come from an imported type; without it an imported number is a false alarm, so set the rule to `warn` there.
- **`no-inline-event-handler`** reports `.addAttribute("onclick", …)` and every other `on*` attribute, which fluent-html throws on when it builds the page, and a run-time value written into the code of an `hx-on` handler (``.addAttribute("hx-on:click", `greet('${user.name}')`)``), also behind a `.replace(/'/g, …)`. A static `hx-on` handler is not reported.
- **`img-requires-alt`** (warn) reports an `Img()` chain with no alt text. `.setAlt("")` is right for a decorative image. An image held in a variable, or handed to a preset with `.apply(avatar)`, is skipped.

### 🔧 Changed

- **`no-tailwind-in-raw-class` reads conditional `setClasses` entries** (`active && "bg-primary"`, `active ? "…" : "…"`), and suggests `.when(Boolean(active), …)`, or `.when(!(active), …)` for the else branch. The `Boolean()` matters: `.when()` skips only `false`, `null` and `undefined`, so `""` and `0` would add the class. It also reads `.addAttribute("class", "…")`. Neither is autofixed.
- **`no-fluent-equivalent-in-setstyle` reads `.addStyle("…")`** the way it reads `.setStyle("…")`.
- **`anchor-requires-cursor-pointer` leaves a link with an address alone**: the browser gives it the pointer. An `A()` with no address and no click verb is still reported, and so is one whose address may be missing (`undefined`, `""`, `open && url`, `user?.url`). The rule never looks at `Button()`.
- **`prefer-form-for` leaves file inputs alone** (`Input("file")`, `.setType("file")`).
- **`prefer-set-method` follows the installed fluent-html**: an attribute the element has no setter for (`loading` on `Video()`) and the ARIA attributes `.setAria()` does not type are not reported. Setters typed `number` get a number: `.addAttribute("rows", "3")` → `.setRows(3)`. A path in the `href` of an `A()`, and `allow`, are reported without a fix, since `.setHref()` takes a resolved route or `externalUrl(…)`, and `.setAllow()` an object.
- **`prefer-htmx-api` leaves a lone `hx-preserve` or `hx-boost` alone**: `setHtmx()` needs an endpoint. On an element that makes a request they are still reported. `hx-swap-oob` now points to `Partial(ids.region, view)`.
- **The class autofix of `no-tailwind-in-raw-class` and `no-tailwind-in-cssclass`** writes the two-argument calls: `border-t-2` → `.border("t", "2")`, `rounded-tl-lg` → `.rounded("tl", "lg")`, `last:border-b-0` → `.last({ border: ["b", "0"] })`. It also fixes negatives (`-mt-2` → `.neg("mt-2")`) and gradient angles (`bg-linear-45` → `.bgLinear(45)`).

### 🐛 Fixed

- **The autofix of `.setClass()` loses no class.** `Div().setClass("js-card p-4")` became `Div().p("4").setClass("js-card")`, where `.setClass()` drops the `p-4` again. It is now `Div().setClass("js-card").p("4")`. Where the element may already have classes (an earlier `.m("2")` or `.nav()`, a variable, your own component), the finding stays and there is no fix: `.setClass()` drops those classes and the typed calls would keep them. **Look for this in code that 4.2.0 or older fixed:** a `.setClass("…")` right after typed calls. `no-setclass-after-fluent-modifier` reports it, except where only variants stand before it: search for `.setClass(` after `.hover({…})`, `.md({…})` or `.variant(…)`.
- **Classes of a utility with no fluent method are no longer rewritten** into a call that does not compile: `justify-items-center`, `border-spacing-2`, `outline-2`, `ring-offset-2`, `scale-x-50`, `scroll-mt-4`, `text-ellipsis` and others. They are still reported, and the message sends them to `.cssProp()`.
- **`no-ternary-in-view-builder` advised `t.children(…)`, which does not exist.** It now names `IfThenElse(condition, () => …, () => …)`, or `IfThen(…)` where one side is empty. These count only `false`, `null` and `undefined` as false, so a condition that can be `""`, `0` or `NaN` becomes `(condition) || null`.
- **`no-conditional-in-setclass` advised `t.addClass(…)`**, which another rule refuses. It now names `.when(Boolean(condition), (t) => t.bg("…"))` and `.setClasses([…])`.
- **`no-dynamic-class-argument` and `no-dynamic-typed-styling-arg` no longer advise `staticManifest`**: it belongs to the safelist extractor and does not make a run-time argument build. They name `.whenMatch()` with one literal per branch, and `.setStyle()`.
- **`prefer-nav-for-internal-links`** names `.nav(routes.page())` with a route from `defineRoutes()`.

**Known limit:** a class whose value is off fluent-html's typed scale (`z-60`, `opacity-33`, `translate-x-1/2`) is still rewritten to the right method with a value TypeScript refuses. Use the bracket form there: `.z("[60]")`.

## [4.2.0] - 2026-12-23 - Exact fluent calls for more inline styles

Follows fluent-html 8.2.0's background, position, aspect-ratio and `backdrop` vocabulary. By @borut-t (#1). `no-fluent-equivalent-in-setstyle` reports more static styles than 4.1.0, so an app that sets it to `error` may see new findings; the rule only suggests, it does not autofix.

### 📦 Packaging

- **`fluent-html` peer floor raised to `>=8.2.0`**: the suggested `.aspect("16/9")`, `.bg("cover")` and `.object("top")` are type errors on 8.1.

### ✨ Added

- **`no-fluent-equivalent-in-setstyle` flags static `aspect-ratio`**, now that fluent-html's `.aspect()` takes ratios: `setStyle("aspect-ratio:16/9")` suggests `.aspect("16/9")`, a decimal ratio or single number suggests the bracket arm (`.aspect("[1.91/1]")`), and `auto` suggests `.aspect("auto")`. Interpolated and other values stay inline.
- **…and `text-indent` and `vertical-align`**: fluent-html has no typed method for either, so a static value suggests `.cssProp("text-indent", "2em")` / `.cssProp("vertical-align", "middle")`, which compile to `[text-indent:2em]` / `[vertical-align:middle]`. Interpolated and functional values (`calc()`) stay inline.
- **…and `background-blend-mode`**: a keyword suggests `.bgBlend("multiply")` etc. `plus-darker` / `plus-lighter` (no `bg-blend-*` class) and multi-layer lists stay inline.
- **…and `box-shadow` and `mix-blend-mode`**: `box-shadow: none` suggests `.shadow("none")` and a static shadow `.shadow("[inset_0_1px_2px_#000]")` (a shadow with an `rgb()`/`rgba()` color stays inline); a `mix-blend-mode` keyword suggests `.mixBlend("multiply")` etc.
- **…and a lone `filter: blur()` or `filter: drop-shadow()`**: `blur(16px)` suggests `.blur("lg")` on the default scale and `.blur("[0.5rem]")` off it; a static `drop-shadow(0 1px 2px #000)` suggests `.dropShadow("[0_1px_2px_#000]")`. Chained filter functions and a drop shadow with an `rgba()` color stay inline.
- **…and `text-shadow` and a lone `backdrop-filter: blur()`**, which fluent-html already expressed: `text-shadow: none` suggests `.textShadow("none")` and a static shadow `.textShadow("[0_1px_2px_#000]")` (a shadow with `rgba()` stays inline); `backdrop-filter: blur(8px)` suggests `.backdropBlur("sm")` on the default scale and `.backdropBlur("[6px]")` off it, and `-webkit-backdrop-filter` gets the same suggestion since the class emits both. Combined filters (`blur(8px) saturate(1.5)`) and `var()` stay inline.
- **…and static `background-attachment` and `background-origin` keywords**: `fixed` / `local` / `scroll` suggest `.bg("fixed")` etc.; `border-box` / `padding-box` / `content-box` suggest `.bg("origin-border")` etc. Multi-layer lists (`fixed, scroll`) stay inline.
- **…and static `background-repeat` and `background-clip` keywords**: `no-repeat` suggests `.bg("no-repeat")`, `round` `.bg("repeat-round")`, `repeat no-repeat` `.bg("repeat-x")`; `text` suggests `.bg("clip-text")`, `padding-box` `.bg("clip-padding")`. Values with no single fluent keyword and the prefixed `-webkit-background-clip` stay inline.
- **…and static `background-size`, `background-position` and `object-position`**, now that `.bg()` and `.object()` take them: `background-size: cover` suggests `.bg("cover")` and a length `.bg("[length:50%_auto]")`; `background-position` keywords map like `object-position`'s (`right top` → `.bg("top-right")`), other values to `.bg("[position:right_0.875rem_center]")`; `object-position` keywords in either order map to fluent's names (`center top` → `.object("top")`, `left bottom` → `.object("bottom-left")`), other values to `.object("[50%_15%]")`.

### 🐛 Fixed

- **`no-fluent-equivalent-in-setstyle` names the exact call for keyword properties**: `white-space`, `text-align`, `cursor` and `overflow` (`-x`/`-y`) suggest `.whitespace("nowrap")`, `.text("center")`, `.cursor("pointer")`, `.overflow("x", "hidden")` instead of a `(…)` placeholder when fluent's union has the value. The `overflow-x`/`-y` hint also said `.overflow("x-…")`, which doesn't type-check; it's now `.overflow("x", …)`. Values outside the union keep the placeholder.
- **…and for `font-weight` and `opacity`**, which need converting: `600` suggests `.font("semibold")` (100–900 map to Tailwind's names, `normal`/`bold` stay), another number `.font("[450]")`; `opacity: 0.5` or `50%` suggests `.opacity("50")`, a value off the steps of 5 `.opacity("[0.33]")`. `bolder`/`lighter` keep the placeholder.
- **…and for `z-index`**: fluent's steps (`0`–`50` by 10, `auto`) suggest `.z("20")`, any other integer `.z("[999]")` / `.z("[-1]")`.
- **`backdrop` is a known variant head**, matching fluent-html's `TailwindState`. `no-tailwind-in-raw-class` now reports `.addClass("backdrop:bg-black/50")` / `.setClass(…)` (it skipped them), and both it and `no-tailwind-in-cssclass` autofix to `.variant("backdrop", { bg: "black/50" })`.

## [4.1.0] - 2026-08-14 - Control flow & exhaustiveness: the two leaking correction classes + the first type-aware rule

The lint arm of the agent-fitness batch (prose-to-compiler candidates 4 and 12): the two correction classes that survived every earlier tool tier become lint findings, and the shipped-P1 Match-default gap gets the plugin's first type-aware rule.

### ✨ Added

- **`prefer-match`** (warn, 💡 suggestions, in `recommended`) — 2+ sibling `IfThen` calls whose conditions are `x.prop === literal` (or `ident === literal`) on one discriminant → merge into `Match(x, "prop", {…})` / `Match(x, {…})`; the consecutive `.when(x === lit, …)` chain twin → `.whenMatch(x, {…})`. **Suggestion-only by design, never an autofix**: whether the merged `Match` compiles depends on the discriminant's union (invisible syntactically — the IfThen chain renders nothing on fall-through, `Match` without a default must be exhaustive), and the fleet's correction census records autofix sweeps introducing bugs twice (rideshare `94ea427`, `1ced103`). The suggestion deliberately emits no default: a non-exhaustive result makes TypeScript name the missing members — the intended end state. Report-only (no suggestion) for non-consecutive siblings (merging would reorder the DOM), repeated literals (both branches render today), and non-zero-param branches.
- **`no-dynamic-typed-styling-arg`** (error, in `recommended`) — the typed-surface twin of `no-dynamic-class-argument`: a non-literal argument into any of the 159 vocab-derived typed styling methods (`.bg(color)`, `.bg(BG[status])`, `.w("px", width)`, `.cssProp("mask-repeat", mode)`) is caught today only by the safelist extractor at css-build time, which single-pass agents never run. The message carries the extractor's own remediation (inline the literal / `staticManifest (defineTheme())`). Ternaries flag even with two literal branches — the extractor resolves literals only. False-positive guard for generic vocab names (`from`, `fill`, `relative`, `select`, `to`, …): the call must show fluent evidence — element-constructor root; a Tag-callback context (`.when`/`.whenElse`/`.apply` param, `.whenMatch` case-object branch or default, `Styler`/`StylerFor` annotation); or a function-parameter-rooted chain with a second typed link and a fluent-token-shaped string literal (no whitespace, no leading `#`/`.` — so d3/knex/gsap/sharp module chains never fire).
- **`match-subset-default`** (error, in `recommended`) — the plugin's **first type-aware rule**: `Match(x, cases, default)` / `Match(x, "key", cases, default)` / `.whenMatch(x, cases, default)` over a discriminant the checker resolves to a finite string/number-literal union or enum, where the cases cover a strict subset — the default silently absorbs the missing members (the shipped Wise payment-status P1). Missing members are reported by name (numeric enums report `PENDING`, not `0`); full coverage plus a default reports the default as unreachable. Graceful no-op without type-aware parser services; bails on open `string`/`number`, non-literal union members, and computed/spread case keys.
- **Type-aware test harness** — `test/type-aware.test.js` runs `RuleTester` through `@typescript-eslint/parser` against a fixture tsconfig (`test/fixtures/type-aware/`), the repo's first typed-program suite.
- **Regenerated vocab tables for fluent-html 8.0.0** (159 methods, 37 unit methods — the surface prune deleted the hx verb aliases, the backdrop filters except `backdropBlur`, the mask/3D-transform/snap/place families, `breakBefore`/`breakAfter`, `scrollM`, `perspectiveOrigin`, `backface`, `isolation`, `hyphens`, `scheme`, `fieldSizing`). Residue fix-table rows and fixtures targeting pruned methods (`rotate-x-`/`scale-z-`/`skew-y-` prefixes, `mask-none`, the stale `snap-` owner) are gone with them; `no-conflicting-classes-in-setclass` keeps its `backdrop-*`/`skew-*` families — those are raw class-string conflict groups, and the Tailwind classes still exist.

### 📦 Packaging

- **`typescript` is a new optional peer** (`>=4.7.4`, `peerDependenciesMeta.optional`) — nothing imports it; the checker arrives via the consumer's parser services, and every other rule keeps working without it.
- **`fluent-html` peer floor raised to `>=8.0.0`** — the fix tables derive from the 8.0.0 surface, and the pruned residue rows assume the pruned vocab (a 7.x vocab would trip the prefix-collision guard).

### 📝 Deferred

- **`MatchValue(value, cases, default)`** carries the identical subset-default hazard and the detection generalizes trivially, but the value-level fallback (`MatchValue(trend, { up: "↑", down: "↓" }, "→")`) is a taught intentional-subset idiom in the house guidelines — flagging it at error would indict doctrine, so it waits on its own severity decision.

## [4.0.0] - 2026-08-14 - Canonical names: fixes target the renamed/merged surface

The lint arm of fluent-html's `llm-styling/canonical-names` (pairs with fluent-html 7.0.0; peer bump lands with the release).

### 💥 Breaking

- **All autofixes and suggestions now emit the canonical methods** — `.bg()`, `.p()`, `.text()`, `.font()`, `.border()`, `.ring()`, `.list()`, `.mask()`, `.bgLinear()`, … — and the 12 directional shorthands own their prefixes (`mt-2` → `.mt("2")`, no longer `.m("t", "2")`). Apps must be on the canonical fluent-html release for fixes to compile.
- **Derivation understands merged vocab rows** — the new `values: { kind: "group" }` spec contributes one exact list per family through the row's own emit fn, so `text-center`, `flex-wrap`, `border-dashed`, `mask-add`, `outline-hidden`, `bg-linear-to-br` all derive with `fixedValue`s. The merges collapsed the residue tables: `RESIDUE_PREFIX_OWNERS` shrank from 15 entries to the 12 shorthand owners + `snap-`; `PREFERRED_EXACTS` is empty (`bold()` is gone).
- **`no-fluent-equivalent-in-setstyle`** suggestions updated (`font-size` → `.text("px", …)`, `margin-top` → `.mt(…)`, `color` → `.text()`, `background` → `.bg()`, `z-index` → `.z()`, …); `no-removed-v4-utilities` message names `.bg()`.

### 💥 Breaking — object-variant autofixes (`llm-styling/object-variants`)

- **Variant-token autofixes now emit the object form** — `hover:bg-blue-600` → `.hover({ bg: "blue-600" })`, `sm:grid-cols-2` → `.sm({ gridCols: "2" })`, nested heads as nested keys (`sm:hover:bg-blue-600` → `.sm({ hover: { bg: "blue-600" } })`), `2xl:` → `.xl2({…})`, directional spacing flattened (`px-16` → `px: "16"`), bare optionals as `true` (`focus:ring` → `.focus({ ring: true })`), non-tier-1 outer heads via `.variant("peer-invalid", {…})`. Object keys derive from `fluent-html/class-vocab`'s `variantKeySpecs` at rule-load (no local table). A non-tier-1 head in nested position is not object-expressible — those tokens report without an autofix. All `.on()`/`.at()` teaching in rule messages replaced.

### ✨ Added

- **`prefer-nav-for-internal-links`** (warn, in `recommended`) — `A(…).setHref("/…")` with an internal literal path is a full-page reload that bypasses the typed route table; the rule points at `.nav(route)`. Escapes: external/protocol-relative URLs, non-literal hrefs (`resolve()`, variables), `setTarget` other than `"_self"`, `setDownload`/`toggle("download")`.
- **`prefer-foreach` matches array-producing spreads beyond `.map()`** — `...Array.from({length: n}, (_, i) => …)` (autofixes to the `ForEach(n, (i) => …)` count overload when the element param is provably unused), `Array.from(iterable, cb)` (autofix: identical `(item, index)` contract), bare `Array.from(iterable)` (autofix to identity render), `.flatMap()` and `Array.of()` (report-only). Closes the audit escapee that survived the one repo with the lint installed.
- **`no-ternary-in-view-builder` catches the variable-assignment form** — `const x = cond ? Tag : Tag` (and `x = cond ? Tag : Tag`) is flagged where both branches are element chains; the guidance points at `IfThenElse`/`Match`.
- **`anchor-requires-cursor-pointer` skips verb-chained anchors** — the click verbs (`.nav`/`.tab`/`.submit`/`.fragment`/`.fire`) stamp `cursor-pointer` themselves as of the template's T4 enforcement, so a verb-chained anchor no longer needs (or gets flagged for) an explicit `.cursor("pointer")`.

- **`require-satisfies-variant-object`** (error, in `recommended`) — an extracted variant style object passed by name (or spread into a variant object) bypasses TS excess-property spell-checking; the rule requires its declaration to be pinned with `satisfies VariantStyleObject`. Same-named non-fluent calls are guarded by a variant-key shape check; unresolvable names (imports, params) are skipped — the rule fires where the declaration is visible.
- **Regenerated vocab tables** for the canonical surface (189 methods, 38 unit methods, 638 derived patterns).

### 📝 Docs

- README rewritten to the canonical surface: pattern table shows the merged prefixes and shorthand owners, and the stale `.addClass("hover:…")` teaching is gone — variants are `.on()`/`.at()`, with the escape-hatch decision list (`.cssProp()`/`.cssClass()`/`.setStyle()`) in its place; config examples reference `no-tailwind-in-raw-class` instead of the deprecated rule.

## [3.0.0] - Escape-hatch closure: CI-blocking raw-class rules

The lint arm of fluent-html's `llm-styling/escape-hatch` scope (pairs with fluent-html 6.8.0).

### 💥 Breaking

- **`no-tailwind-in-raw-class` supersedes `no-known-modifiers-in-setclass`** in the recommended preset, at **error**. The old rule remains registered but deprecated (`replacedBy`) and is out of `recommended`. The new rule is prefix-anchored: derived fix-table exacts/prefixes, known variant heads (incl. `[&…]` arbitrary selectors), or Tailwind-shaped tokens whose root is in the generated `TAILWIND_ROOTS` list (1073 roots from the lib's pinned Tailwind design system) — so `sidebar-backdrop`/`entry-row` style custom classes are never false positives. Autofix rewrites whole calls to fluent chains, folding variant tokens into `.on()`/`.at()` (incl. nested `sm:hover:`).
- **`no-dynamic-class-argument`** (error): non-literal args to `addClass`/`setClass`/`cssClass` — the safelist extractor records literals only, so computed classes silently vanish from production CSS. Message routes to `.when()`/`Match` literal branches or `staticManifest`.
- **`no-tailwind-in-cssclass`** (error): the inverse guard — Tailwind utilities inside the `.cssClass()` non-Tailwind marker autofix back to the typed surface.

### ✨ Added

- **Regenerated vocab tables** for fluent-html 6.8.0: `VOCAB_METHODS` now includes `.appearance()`, `.wrap()`, `.content()`, `.cssProp()` (201 methods; 636 derived patterns) + the new `TAILWIND_ROOTS` set. Suggestions naming the new methods apply to apps on fluent-html ≥6.8.0.

## [2.0.0] - Vocab-derived fix tables

`no-known-modifiers-in-setclass` no longer carries a hand-maintained pattern table — the ~780-line `FIXABLE_PATTERNS`/`MODIFIER_MAP` block is **derived from `fluent-html/class-vocab` at rule-load** (fluent-html's C-05 single source of truth, ~600 patterns). The hand table had already drifted: it was missing `shadowColor`/`fontFamily` prefix coverage and the `group`/`peer` markers, and suggested methods deleted in fluent-html v6 (`.position()`, `.display()`, `.flex1()`).

### 💥 Breaking

- **`fluent-html` >= 6.7.0 is now a peer dependency** (that release added the `values`/`doc` row enrichment the derivation reads). Only `no-known-modifiers-in-setclass` loads it — lazily, with a descriptive error if it's missing — so the other rules keep working without the peer.
- **Node >= 20.19 required** (`engines`): fluent-html ships ESM and the CJS rule loads it via `require(esm)`.
- **Autofix targets changed where the old table was wrong**: `absolute`/`relative`/… → `.absolute()`/`.relative()` (was dead `.position(...)`), display keywords → `.block()`/`.inlineBlock()`/… (was dead `.display(...)`), `flex-1` → `.flex("1")` (was dead `.flex1()`).

### ✨ Added

- Coverage the hand table never had, for free from the vocab: all v6 methods (`stroke-*` width/color split, `decoration-*` style/thickness/color split, `text-shadow-*`/`drop-shadow-*`/`inset-shadow-*` size/color splits, `snap-align-*`, `mask-*` composites, 3D transforms `rotate-x-*`/`scale-z-*`, grid lines `col-start-*`, gradient keyword exacts `bg-linear-to-*` vs angle `bg-linear-45`, `@container`, named `group/`/`peer/` markers, and every literals-list keyword as an exact match with its value in the message, e.g. `ease-out` → `.ease('out')`).
- Directional two-arg exact fixes (`overflow-x-auto` → `.overflow("x", "auto")`).
- Collision guards: a vocab row whose prefix is claimed twice without a residue entry, or two rows emitting the same exact class without a preference entry, throw at rule-load — new library releases can never silently mis-map.
- `test/derivation.test.js` — ordering invariants, drift pins, residue disambiguation, end-to-end autofix through the derived table.

## [1.9.0]

### Added

- **`prefer-foreach`** (recommended: warn, 🔧) — flags `.map()` used as element children and rewrites it to `ForEach`. Catches **both** the spread form `Div(...xs.map(Row))` and the array-child form `Div(xs.map(Row))` (neither of which `prefer-variadic-children` sees — that rule only matches a literal `[a, b]` array). Only `ForEach` carries the `count`/range overloads and the `ForEachKeyed` morph-stable upgrade path, so a raw `.map()` silently forfeits keyed reconciliation (focus/scroll on reorder). The fix drops the `...`, wraps the list (`Div(ForEach(xs, Row))`), and adds `ForEach` to the existing `fluent-html` import when missing. Report-only (no auto-fix) for the two behaviour-changing shapes: a callback that reads the 3rd `array` param (`ForEach` passes only `(item, index)`) and `.map(fn, thisArg)` (no `ForEach` slot for `thisArg`). Gated on the built-in element functions, so descriptor arrays (`f.select("role", OPTIONS.map(…))`), `.flatMap()`, and plain data transforms are never touched.

## [1.8.0]

### Added

- **`no-fluent-equivalent-in-setstyle`** (recommended: warn) — flags static CSS inside `.setStyle()`/`.setStyles()` that a fluent method already covers (`width:44px` → `.w("px", 44)`, `font-size:1.9rem` → `.textSize("rem", 1.9)`, plain hex colors → theme tokens). Interpolated and functional values (`linear-gradient()`, `rgba()`, `color-mix()`, `clamp()`, `calc()`, `var()`, `url()`) and properties with no fluent equivalent are never flagged — those remain the legitimate inline-style escape hatch. Takes `{ ignoredProperties }`; email views should disable it via a config override since email requires inline CSS.

### Changed

- **`prefer-set-method`** — maps three more attributes to their typed setters: `dirname`→`setDirname`, `formtarget`→`setFormtarget`, `formenctype`→`setFormenctype`.

## [1.7.0] - fluent-html v6

Aligns the plugin with the fluent-html v6 (greenfield) API surface.

### Added

- **`prefer-toggle`** (recommended: warn, 🔧) — boolean `addAttribute("disabled", …)` → `.toggle("disabled")`. Boolean attributes have no named setters in v6; they render bare via `.toggle()`.
- **`no-removed-v4-utilities`** (recommended: error) — flags Tailwind v3 utilities removed in v4: the `*-opacity-*` family (use the slash modifier) and cross-family gradient conflicts (`bg-gradient-*`/`bg-linear-*`/`bg-radial`/`bg-conic`).
- **`no-raw-icon-string`** (recommended: warn) — flags `Raw("<svg…>")` icon injection; use the typed SVG element builders (`Svg`/`Path`/`Circle`/`LinearGradient`/…).
- A complete **Rules** table in the README (all 22 rules, severities, accurate auto-fix markers).

### Changed

- **`prefer-set-method`** — dropped the removed boolean setters from its map; now also flags `addAttribute("aria-*"/"data-*"/"style"/"role"/"title"/"tabindex")`, and maps `crossorigin`→`setCrossOrigin` / `referrerpolicy`→`setReferrerPolicy` (+ `hreflang`/`inputmode`/`http-equiv`).
- **`prefer-form-for`** — its suggestion text now points to the `Form<T>` binding instead of the removed `formFor()` (the rule id is unchanged).
- The generated class vocabulary tracks the v6 method set (134 methods), including the position/display shortcuts, `flexShorthand`, and `htmxIndicator`.
- **`prefer-unit-overload`** — the CSS unit list (`px`/`rem`/`%`/`vh`/…) is now generated from the library's `UNITS` (via `VOCAB_UNITS` in `vocab.generated.ts`) and drift-guarded by `vocab-drift`, instead of being hardcoded in the rule.

### Fixed

- README: the `no-known-modifiers-in-setclass` pattern table suggested the removed `.position()`; now `.absolute()`/`.relative()`/`.fixed()`.
