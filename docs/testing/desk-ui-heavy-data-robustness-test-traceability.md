# Desk UI heavy-data layout robustness test traceability (Refs #831)

Status: active. Testing spec for the T2 desk UI heavy-data layout
robustness change ([issue #831](https://github.com/MingChen1501/hotel-mgmt/issues/831)),
owned by `qa-lead`. It maps the six done-conditions `AC-ROB-1`..
`AC-ROB-6` (owned by `product-owner` in
`docs/product/acceptance-criteria.md`
[section 37](../product/acceptance-criteria.md#37-desk-ui-heavy-data-layout-robustness-refs-831))
and the presentation-scoped requirements `FR-ROB-1`..`FR-ROB-6` plus
`NFR-ROB-1` (owned by `business-analyst` in
`docs/requirements/mvp-requirements.md`
[section 45](../requirements/mvp-requirements.md#45-desk-ui-heavy-data-layout-robustness-refs-831))
to their guards: the existing pins on disk at this spec head, the
guard registry `G-ROB-1`–`G-ROB-7` (obligations the implementation PR
creates or extends), the owner cases `ROB-C1`–`ROB-C12`, the evidence
rule `ROB-E1`, and the residual-risk note `ROB-R1`.

Companion specs: the product-owner scope, heavy data profile, UI
contract delta, preserved parity list, and guard/evidence requirements
in `docs/product/desk-ui-heavy-data-robustness.md`; the acceptance
conditions in `docs/product/acceptance-criteria.md` section 37; the
requirements, no-change statements, and `qa-lead` handoff in
`docs/requirements/mvp-requirements.md` section 45; the decision D-49
in `docs/project/decision-log.md`; the architecture delta and
per-flow diagrams in `docs/architecture/hld.md` section 35 and
`docs/architecture/lld.md`
[section 44](../architecture/lld.md#44-desk-ui-heavy-data-layout-robustness-refs-831);
the layout-robustness boundary note in
`docs/technical/desk-ui-fact-schema.md`
[section 9](../technical/desk-ui-fact-schema.md#9-layout-robustness-boundary-refs-831);
the #830 board-parity testing spec
[`desk-ui-parity-test-traceability.md`](desk-ui-parity-test-traceability.md);
the DOM-diff allowlist [`dom-diff-allowlist.md`](dom-diff-allowlist.md);
and the living #563 audit record with its evidence index
[`evidence/563/README.md`](evidence/563/README.md). This spec
implements no screen, changes no guard, changes no CSS or catalogue
key, and adds no MVP capability or FR wording.

Status at this spec head (branch stack on #842 / specification head
`b36e440`, code tree byte-identical to `origin/master` `9717b99`):
no heavy-data guard or `docs/testing/evidence/831/` record exists on
this branch. The dev PR #839 (`ao/hotel-mgmt-1435/831-heavy-data-audit`,
implementation commit `671a90d`) carries the first-draft guard
`app/e2e/heavy-data-layout.spec.ts` and `docs/testing/evidence/831/`
plus the CSS fixes; its review requested changes and named two guard
gaps recorded as mandatory obligations below: the draft covers 7 of
the 10 audited surfaces (shell/nav, Stay, Book, and Onboarding rely on
screenshots alone) and does not measure or assert text/control
overlaps, 44px targets, usable scroll, or load-stability thresholds.
Every `G-ROB-*` entry is therefore a **pending obligation** at this
spec head, not a passing guard; no row marks a guard complete, and the
slice is not complete until the implementation PR merges and
`qa-lead` re-pins every row with `file:line` at the merged head.

## 1. Scope, tier, and no-change statements

- Tier T2 confirmed by `product-owner` (D-49, section 37) and
  `architect` (LLD 44): reader-visible layout/CSS robustness only.
  Every desk surface — shell/nav, Main, Stay, Onboarding, Rooms, Book,
  Folio, Admin, Manage, and Bookings — with Print checked for
  shared-rule leakage, must stay smooth, readable, and unbroken at
  1200px content width under the heavy profile seeded through the
  public contract only into an isolated `hotel-lab-*` compose lab
  (guard-checked, `down -v` after capture).
- No product behaviour, API, backend, data-model, refusal, copy,
  catalogue key, token, route, feature, or print-output change. Fixes
  are screen-scoped layout CSS inside the single `@media screen` block
  of `app/src/App.vue`; `docs/design/*` stays read-only and
  byte-identical; the `@media print` blocks in `BookView.vue` and
  `PrintView.vue` stay byte-identical.
- Every #830 board-parity closure (`AC-PAR-1`..`AC-PAR-10`, D-48) and
  every recorded owner-requested/decided divergence and app-required
  extra stands unchanged: G-ST-1 reviewer role select (#567), G-BK-1
  app-localized Book DatePicker (#581), G-SH-4/D-29 narrow nav spacing
  (#648), G-BM-1/D-28 booking decisions (#648), G-SH-5 design files
  read-only, sign-in gate and account disclosure, offline banner,
  app-only Manage/Bookings tabs, DailySheet line, Move room card
  (#647), app-only five-lane room board and Main room-map section,
  unknown-floor group, Rooms housekeeping buttons, wizard steps 2–4,
  and the recorded flow states.
- Guards are extended, never deleted or weakened: every existing
  assertion in the layout/restyle suites, design-facts gate, DOM-diff
  gate, catalogue/shell checks, and print-isolation tests keeps its
  meaning; design-facts and DOM-diff stay in place and green with no
  allowlist entry widened, and any structural re-pin is a
  content-verified re-pin to the as-built layout.
- No MVP row moves: the 57-row MVP coverage count in
  `traceability-matrix.md` stands unchanged at 57/57; `FR-ROB-1`..
  `FR-ROB-6` and `NFR-ROB-1` are presentation-scoped obligations in
  requirements 45.3–45.4, and no existing MVP row cites this slice as
  its guard. The slice rows live in `traceability-matrix.md`
  section 37.
- Any layout break that needs behaviour, API, backend, data-model,
  refusal, copy/catalogue, token, route, feature, or print-output
  change is out of scope and filed as a follow-up with its screenshot
  and reproduction instead of fixed here.

## 2. Pins on disk at this spec head

Every `file:line` below was read on this branch head (code tree
byte-identical to `origin/master` `9717b99`). They prove today's
pre-fix layout, restyle, print-isolation, and audit discipline; the
implementation PR extends or rewrites them in place, updates asserted
values where needed, and never deletes a test without a replacement.

| Surface | Existing pins (`file:line`) | What they prove today / what the implementation PR updates |
|---|---|---|
| Lab isolation and 1200px evidence discipline | `script/compose-lab-guard.sh:35-38` (mutating verb list, fail/pass), `:90-107` (shared-project refusal and isolated `-p` allow), `:144-145` (self-test isolated `up` and `down -v`); `docs/testing/evidence/563/README.md:10-17` (Chromium 1200px capture method), `:126-154` (2026-12-20 isolated `hotel-lab-*` discipline, guard-checked, `down -v`), `:212` onwards (living-record rule) | The shared `hotel-mgmt` project is protected and isolated labs are blessed today; no heavy seed record or `docs/testing/evidence/831/` directory exists at this spec head. `G-ROB-1`/`G-ROB-2` create the heavy seed record, counts, screenshots, measurements, and teardown note under that directory |
| Shell/nav | `app/src/App.vue:135-160` (shell/setup header, brand, nav items), `:524` (`@media screen`), `:551-560` (60px single-row header), `:569-576` (brand ellipsis), `:598-615` (nav tab with `min-height: 44px`), `:2765-2771` (D-29 narrow band below 1280px); `app/src/shell-restyle.test.ts:100-110` (tab padding/radius/44px), `:118-133` (D-29 narrow band), `:162-167` (header controls 44px) | The shell is pinned as a fixed 60px row with non-shrinking tabs and the recorded brand ellipsis. `G-ROB-3` adds the 1200px heavy-data check: long configured hotel name stays inside the brand area, no tab/locale/account control clips, wraps, shrinks below 44px, or overlaps, and the D-29 rule holds |
| Main | `app/src/views/DeskView.vue:47` (`.desk-cards`), `:239` (`desk-board`), `:334` (`desk-roommap`), `:382` (`.rooms-grid`); `app/src/App.vue:741-743` (`repeat(3, minmax(0, 1fr))`), `:776-790` (`.desk-table` and cells), `:800-825` (card lists); `app/src/main-restyle.test.ts:100` (three-card grid), `:126` and `:138` (44px controls); `app/src/views/DeskView.test.ts:239-268` (plain two-cell stay rows), `:291-335` (separate housekeeping cards) | The three-card grid, headerless two-cell stay rows, separate housekeeping cards, five-lane board, and six-column room map are pinned on example data. `G-ROB-3`/`G-ROB-4` exercise 50 rooms, long guest/room-type names, and long lists: no overflow/clipping/overlap, five-lane board and six-column map preserved, words wrap in cells, refresh/housekeeping buttons stay visible and non-shrinking at 44px |
| Stay | `app/src/views/StayView.vue:17` (`stay-panels`); `app/src/App.vue:1028-1030` (`1fr 1fr` two-panel grid); `app/src/stay-restyle.test.ts:163-166` (panel grid), `:217-223` (44px controls), `:250` (44px buttons); `app/src/views/StayView.test.ts:421-470` (populated/conditional status line) | The two-panel layout, conditional status paragraph, and 44px controls are pinned on example data. `G-ROB-3` adds long guest/room-type/stay option labels and long lists at 1200px: selects stay bounded to their column, panels stay `1fr 1fr`, no control shrinks or overlaps, and no text clips |
| Onboarding | `app/src/views/OnboardingView.vue:17` (`onboarding-view`); `app/src/App.vue:1851` (`width: 560px`), `app/src/views/OnboardingView.vue` wizard steps 1–4; `app/src/onboarding-restyle.test.ts:174-176` (centred 560px column), `:242-248` and `:306-317` (44px controls/buttons); `app/e2e/design-facts.spec.ts:60-73` (targeted `GetHotelConfig` route-mock pattern with a no-silent-skip assertion) | The wizard's 560px column, slim setup header, steps 1–4, and 44px controls are pinned; the design-facts gate already proves the unconfigured `/onboarding` state can be rendered without weakening product redirects. `G-ROB-3` adds the heavy long hotel-name/long-control check in the same unconfigured route state (second isolated lab or targeted `GetHotelConfig` mock with the mock-consulted/no-redirect assertion) and checks the 560px column holds |
| Rooms | `app/src/views/RoomsView.vue:117` (`.rooms-grid`); `app/src/App.vue:1700-1702` (`repeat(6, 1fr)`); `app/src/rooms-restyle.test.ts:194` (six-column grid), `:257-264` (44px reload/chip targets); `app/src/views/RoomsView.test.ts:197-227` (summary counts equal cards), `:232-261` (per-card chips/type/notes) | The six-column grid, count/card invariant, bare chips, and housekeeping buttons are pinned on example data. `G-ROB-3` adds 50 rooms with long room-type/guest text: grid stays `repeat(6, 1fr)`, zero-minimum cards wrap text, chips/buttons stay inside each card and non-shrinking, no document overflow |
| Book | `app/src/views/BookView.vue:18` (`book-layout`); `app/src/App.vue:873-875` (`1.3fr 1fr`); `app/src/book-restyle.test.ts:134` (top grid), `:189-199` (44px controls and four-field stay grid), `:230` (44px buttons); `app/e2e/design-facts.ts:350-363` and `app/src/views/BookView.test.ts` (app-localized DatePicker pin, G-BK-1) | The two-column layout, four-field stay grid, app-localized DatePicker, and 44px controls are pinned. `G-ROB-3` adds long guest/room-type names in fields, quote rows, and selects: bounded controls, no column widening, no DatePicker/calendar clipping or overlap |
| Folio | `app/src/views/FolioView.vue:102` (`folio-layout`); `app/src/App.vue:1182-1184` (`1fr 1fr`); `app/src/folio-restyle.test.ts:144-151` (equal columns), `:209-215` (44px controls), `:242` (44px buttons); `app/src/views/FolioView.test.ts:192-204` (money display shape) | The equal two-column charges/payments grid and 44px controls are pinned on example data. `G-ROB-3` adds a 30+ line heavy folio with a long guest/room title and long charge-item names: columns stay equal, titles/lines wrap, amounts stay legible and non-shrinking, page scrolls normally |
| Admin | `app/src/views/AdminView.vue:65` (rows), `:217` (config error hook), `:230-246` (curated config summary); `app/src/App.vue:1351-1360` (`1.2fr 1fr` and `1fr 1fr` grids); `app/src/admin-restyle.test.ts:142-154` (grids), `:220-261` (44px create/form buttons); `app/src/views/AdminView.test.ts:229-264` (curated three-row config) | The card grids, curated three-row config summary, role controls, and 44px buttons are pinned. `G-ROB-3` adds 25+ long-name accounts and 39+ audit entries: user/audit rows wrap, row selects/buttons stay visible and non-shrinking, no clipped row action, loading/error states unchanged |
| Manage | `app/src/App.vue:2226-2228` (`1.4fr 1fr` type grid), `:2275` (`.manage-row-main`); `app/src/views/ManageView.vue:50-57`, `:209-217`, `:419-427` (numbered section headings); `app/src/views/ManageView.test.ts:272-312` (screen shape/title/intro), `:569-663` (nightly price grid) | The type grid, numbered `h2` sections, room/price rows, and controls are pinned. `G-ROB-3` adds long room-type/rate-plan names and 50 rooms: row text wraps, row Edit/save controls stay non-shrinking, inputs stay inside their column, no overflow/overlap |
| Bookings | `app/src/views/BookingsView.vue:179` (row), `:143-246` (list/detail); `app/src/App.vue:2617` (`.bookings-row`), `:2655` (`.bookings-row-open`), `:2738` (`.bookings-detail-line dd`); `app/src/bookings-restyle.test.ts:27-39` (44px register/row actions); `app/src/views/BookingsView.test.ts:333-379` (register decisions, G-BM-1/D-28) | The row grid, row action, detail values, and 44px actions are pinned. `G-ROB-3` adds 60+ default-range bookings with long guest/reference/room-type/state values: cells and detail values wrap, row action wraps inside its cell, list/detail grid columns hold, no overflow/overlap |
| Print and screen-style authority | `app/src/views/PrintView.vue:2` (`print-view`), `:1345` (`@media print`); `app/src/views/BookView.vue:1259` (`@media print`); `app/src/views/PrintView.test.ts:267-275` (invoice matches folio), `:649-655` (active-document isolation), `:725-745` (`@media print` isolation selectors); `app/src/shell-styling.test.ts:79-108` (shell stylesheet entirely inside `@media screen`, view stylesheets print-only) | The single screen-style authority and print-only isolation are pinned today. `G-ROB-3`/`G-ROB-5` add the 1200px Print check (the longest in-house option cannot widen the stay select or page) and prove no `@media print` rule or printed output changed while fixes stay inside `@media screen` |
| Design-facts and DOM-diff gates | `app/e2e/design-facts.spec.ts:163-178` (matching DOM passes all seven boards), `:533-590` (live shell/screen conformance incl. Onboarding route mock), `:697-861` (live decided DOM/table/room-map assertions); `app/e2e/design-facts.ts:109-117` (`SCREEN_TABLE`), `:176` (`DECIDED_CONTENT`), `:214-239` (Main table facts), `:240-254` (room-map facts); `app/e2e/dom-diff.spec.ts:317-402` (allowlist shape/length), `:665-753` (Rooms allowlist), `:810-822` (live extraction), `app/e2e/dom-diff.ts:115-147` (Main allowlist), `:311-365` (Rooms allowlist) | The gates are in place and green at the base (30/30 design-facts, 29/29 DOM-diff at the #830 merged head). `G-ROB-6` re-runs them on a fresh isolated lab; no assertion or allowlist entry is deleted, weakened, or widened; any structural pin update is content-verified and re-pinned to the as-built layout; `docs/testing/dom-diff-allowlist.md` records the #831 no-widening note |
| Catalogue, shell, doc, and token gates | `script/catalogue-coverage-check.sh:105-123` (runtime mirrors byte-identical to `messages/en.json`); `app/src/theme/tokens.ts` (token pins); `script/shell-served-check.sh`; `script/markdown-link-check.sh`; `script/doc-pin-check.sh`; `script/harness-conventions-check.sh`; `app/src/views/PrintView.test.ts:725-745`, `app/src/shell-styling.test.ts:79-108` | These gates are green at the base and prove catalogue parity, shell serving, doc links/pins, harness conventions, and print isolation. `G-ROB-5`/`G-ROB-6` require them to stay green with `docs/design/*` byte-identical and zero diffs under tokens, catalogue, contracts, services, or print rules |
| Heavy-data guard and evidence draft (PR #839, not on this spec branch) | PR #839 (`ao/hotel-mgmt-1435/831-heavy-data-audit`, head `69f7684`, implementation commit `671a90d`): `app/e2e/heavy-data-layout.spec.ts` (draft, 4 tests covering Main, Rooms, Folio, Admin, Manage, Bookings, and Print) and `docs/testing/evidence/831/` (`README.md`, `seed-summary.json`, `measurements.json`, VI/EN 1200px PNGs) | The draft proves the audit is feasible and records the seven layout breaks fixed on that branch, but reviewer findings are binding obligations here: the guard covers only 7 of 10 surfaces (add Stay, Book, shell/nav, Onboarding), does not measure/assert text-control overlap, 44px target size, adjacent-target overlap, usable scroll, or load-stability thresholds; the evidence README/PR overclaims a 50-row audit read where `seed-summary.json` records 39; and the refreshed #563 Main side-by-sides show fallback `roomDetail` secondary cells instead of the design's departure-date cells. `G-ROB-1`..`G-ROB-7` close these before merge |

Pass evidence for the existing guards at this spec head: the code tree
is byte-identical to `origin/master` `9717b99`, where the app unit
suite (616 tests), app-build, browser-e2e, design-facts, DOM-diff,
catalogue-coverage, shell-served, doc-pin, link, and harness checks
are the baseline the implementation PR re-runs. This spec PR changes
documentation only, so it adds no code/guard evidence of its own; the
implementation PR supplies fresh runs for every `G-ROB-*` obligation
and `ROB-E1`.

## 3. Guard registry G-ROB-1–G-ROB-7, cases ROB-C1–ROB-C12, evidence rule ROB-E1, residual risk ROB-R1

Naming: the guard registry uses `G-ROB-1`–`G-ROB-7` (matching the
`qa-lead` handoff in requirements 45.5), the owner cases use
`ROB-C1`–`ROB-C12`, the evidence rule is `ROB-E1`, and the
residual-risk note is `ROB-R1`; none collides with `AC-ROB-*`,
`FR-ROB-*`, `NFR-ROB-1`, `D-49`, `AC-PAR-*`, `G-PAR-*`, `DD-*`, or
the sibling registries. All seven guards are **pending obligations**
at this spec head: the implementation PR creates or extends each one
and `qa-lead` re-pins it with `file:line` at the merged head. Every
guard fails if an existing assertion is deleted, skipped, or relaxed
to make room for the layout fix, or if a fix masks overflow with
`overflow: hidden`/`clip` or adds a nested scroll trap.

| Guard | Case(s) and obligation | Lands in (implementation PR) |
|---|---|---|
| `G-ROB-1` | `ROB-C1` — isolated heavy-data lab seed and teardown. An isolated `hotel-lab-*` compose project with isolated volumes is brought up after `script/compose-lab-guard.sh` checks; the heavy profile is seeded through the public API contract only (never direct SQL or seed-file injection) and verified through contract reads: ~50 rooms across multiple floors plus at least one floorless room covering all five display states, 60+ long-name guests including Vietnamese diacritics and at least one long unbroken token, long room-type names, long rate-plan names, long hotel-facing names, at least 30 charge/payment lines on one folio, at least 39 audit entries, 60+ bookings inside the default seven-night range, 25+ staff accounts, and long lists/selects (Print stay select, Stay/Book guest or room-type selections). The observed counts are recorded in `docs/testing/evidence/831/seed-summary.json` and match the evidence README/PR body (no claim may exceed the record, e.g. 39 audit entries must not be reported as 50); every lab is torn down with `down -v` after capture and the shared `hotel-mgmt` project is untouched | `docs/testing/evidence/831/seed-summary.json`, `docs/testing/evidence/831/README.md`, `script/compose-lab-guard.sh` invocation record; PR body `ROB-E1` evidence |
| `G-ROB-2` | `ROB-C2` — per-surface 1200px audit record. Every desk surface — shell/nav, Main, Stay, Onboarding, Rooms, Book, Folio, Admin, Manage, Bookings — plus Print when a shared rule can touch it is captured and inspected at 1200px content width in VI, and in EN where layout is locale-sensitive, with screenshots, measurements, seed summary, per-surface finding/disposition, before/after evidence for fixed breaks (or filed follow-up link), and teardown note under `docs/testing/evidence/831/`. Onboarding may use a second isolated unconfigured lab or the targeted `GetHotelConfig` route-mock pattern (`app/e2e/design-facts.spec.ts:60-73`) with the no-silent-skip/public-redirect assertions intact. The affected #563 living-record entries and images are refreshed in the same change with a corrected seed description (including the Main in-house departure-date cells, not fallback room labels) | `docs/testing/evidence/831/README.md`, `docs/testing/evidence/831/vi/*.png`, `docs/testing/evidence/831/en/*.png`, `docs/testing/evidence/563/README.md`, refreshed `docs/testing/evidence/563/*.png`, #563 audit comment change log |
| `G-ROB-3` | `ROB-C3`–`ROB-C8` — 1200px heavy-data Playwright guard across all ten desk surfaces plus Print. Extend `app/e2e/heavy-data-layout.spec.ts` from the draft to render the recorded heavy fixture at `viewport` 1200 and assert on every desk surface (shell/nav, Main, Stay, Onboarding via the targeted `GetHotelConfig` mock, Rooms, Book, Folio, Admin, Manage, Bookings; Print for shared-rule leakage): document and body horizontal `scrollWidth <= innerWidth`; zero visible elements past the viewport horizontally; zero clipped/cut-off text or controls (including `overflow: hidden`/`clip` scrollWidth/scrollHeight checks, excluding only the recorded D-29 brand ellipsis); zero text/control overlaps and zero adjacent-target overlaps measured by a real bounding-box intersection probe (published in `measurements.json`, not asserted by prose alone); long guest/room-type/rate-plan/hotel/charge/config/audit text including the long unbroken token wraps inside its card/cell/row/select and stays readable (not ellipsized away); preserved board proportions and column counts (Main three-card grid, five-lane board and six-column room map; Rooms `repeat(6, 1fr)`; Folio equal `1fr 1fr`; Stay `1fr 1fr`; Book `1.3fr 1fr` and four-field stay grid; Onboarding `560px` column; Admin `1.2fr 1fr` and `1fr 1fr`; Manage `1.4fr 1fr`; Bookings row grid); non-shrinking controls (row actions, tabs, selects, chips, locale pill, account disclosure) with 100% of interactive controls at least 44×44 CSS px and visible/operable; bounded controls (Print stay select, Stay/Book/Manage selects/inputs inside their column); Print screen render passes the same no-overflow check while `@media print` rules and printed output stay unchanged. A surface covered by screenshot evidence alone must be named explicitly in the evidence record; `G-ROB-3` requires the guard to cover at least all ten desk surfaces (Onboarding may be a dedicated test using the route mock), with Print included when shared rules touch it | `app/e2e/heavy-data-layout.spec.ts` (extend all-surface tests, overlap/target/scroll/proportion assertions), `docs/testing/evidence/831/measurements.json` |
| `G-ROB-4` | `ROB-C9` — load stability and usable scrolling. Under the heavy fixture at 1200px, measure and assert stable load and usable scroll: record layout-shift entries and cumulative layout shift (CLS) on load, and require no material layout shift (material = cumulative score ≥ 0.1 on the Web Vitals boundary or any horizontal displacement of visible content; loading-to-content insertion must settle without a visible jump); record long tasks and require no long-task regression against the same screen's master baseline (heavy-fixture max long-task duration must not exceed the same-screen master-baseline max by more than 20%, with raw baseline and heavy values recorded; no new long task > 200 ms); assert page vertical scroll works under long lists with no nested scroll trap, no added `max-height`/`overflow: auto|scroll` container on desk content, and every row/action reachable at the page level. The measurements are written to `docs/testing/evidence/831/measurements.json` and summarised in the evidence README | `app/e2e/heavy-data-layout.spec.ts` (load/scroll assertions), `docs/testing/evidence/831/measurements.json`, `docs/testing/evidence/831/README.md` |
| `G-ROB-5` | `ROB-C10`, `ROB-C8` — layout/CSS-only scope, print non-leakage, and preserved parity/decisions/extras. Diff-scope check: the implementation PR changes only screen-scoped layout CSS inside the single `@media screen` block (`app/src/App.vue:524`), `app/e2e/heavy-data-layout.spec.ts`, test/evidence/living-record docs, and content-verified spec pins; zero diff under `services/`, `contracts/`, `messages/`, `app/src/theme/tokens.ts`, `app/src/router.ts`, `app/src/api/client.ts`, `docs/technical/api-spec.md`, `docs/technical/schema.md`, `docs/technical/error-handling.md` (beyond the section 9 boundary note on `desk-ui-fact-schema.md`), or the `@media print` blocks (`app/src/views/BookView.vue:1259`, `app/src/views/PrintView.vue:1345`); `docs/design/*` is byte-identical (`git diff --exit-code docs/design`); no new `overflow: hidden`/`clip`/`auto`/`scroll` masking or nested scroll trap is introduced; no column count/proportion is changed or card/lane removed to avoid a break; no copy/catalogue key or token changes; `script/catalogue-coverage-check.sh`, `script/shell-served-check.sh`, `script/doc-pin-check.sh`, `script/markdown-link-check.sh`, and `script/harness-conventions-check.sh` stay green; every preserved #830 parity decision (`AC-PAR-1`..`AC-PAR-10`) and every recorded divergence/extra guard stays green; any break needing out-of-scope change is filed as a follow-up with screenshot and reproduction | Diff review + CI gates + re-run of `app/src/*-restyle.test.ts`, `app/src/shell-styling.test.ts`, `app/src/views/*.test.ts`, `app/e2e/design-facts.spec.ts`, `app/e2e/dom-diff.spec.ts`, `docs/testing/dom-diff-allowlist.md` #831 note |
| `G-ROB-6` | `ROB-C11`, `ROB-C12` — gates, living record, evidence rule, rollback, and break disposition. Design-facts and DOM-diff gates stay in place and green on a fresh isolated lab (30/30 and 29/29 at baseline; any structural pin update is a content-verified re-pin to the as-built layout, never a deletion, skip, weakening, or allowlist widening; observations recorded in `docs/testing/evidence/831/README.md`); every affected component/unit/browser test is updated in place and passes; the #563 living record and affected images are refreshed in the same change; the evidence record's observed counts match the seed; every break found is recorded as fixed here (with before/after screenshots and guard or screenshot evidence) or filed as a follow-up with its reproduction; the T2 spec delta and a head-quoting `spec-reviewer` `SPEC-GATE PASS` verdict exist before the implementation PR merges; rollback is a single revert of the implementation PR with no schema, migration, stored data, API, catalogue, token, or deployment surface to undo | `app/e2e/design-facts.spec.ts`, `app/e2e/dom-diff.spec.ts`, `docs/testing/dom-diff-allowlist.md`, `docs/testing/evidence/831/README.md`, `docs/testing/evidence/563/README.md`, PR body, `ROB-E1` |
| `G-ROB-7` | `ROB-C9` — measurable stability targets in the evidence record. `docs/testing/evidence/831/measurements.json` records, for every audited surface and locale, the raw measurements behind `NFR-ROB-1` and the fixture profile/targets verbatim: viewport 1200, seed summary reference, `horizontalOverflowPx` (document/body), `offscreen` count, `clipped` count, `overlaps` list/count (text/control and adjacent-target), `controlsTotal`, `controlsUnder44` count, `scrollable` and `nestedScrollTrap` result, `cls` and `layoutShifts`, `longTasks` and max duration, and same-screen master-baseline values for the load-stability comparison. Targets: 0 overflow, 0 clipped/offscreen, 0 overlap findings, 0 material CLS, no long-task regression, usable page scroll, 100% of interactive controls at 44×44 with 0 adjacent-target overlaps. The evidence README summarises these against the seed counts and names any surface relying on screenshot evidence alone | `docs/testing/evidence/831/measurements.json`, `docs/testing/evidence/831/README.md`, `app/e2e/heavy-data-layout.spec.ts` assertions |

`ROB-E1` — Evidence rule (pending the implementation PR, not a
separate test file): the implementation PR records in its body and in
`docs/testing/evidence/831/README.md` the isolated `hotel-lab-*` seed
summary and observed counts (`seed-summary.json` must match the text,
including the 39+ audit entries), the `down -v` teardown note and
confirmation that the shared `hotel-mgmt` project was untouched, the
1200px VI and locale-sensitive EN capture for each of the ten desk
surfaces plus Print (shell/nav, Main, Stay, Onboarding, Rooms, Book,
Folio, Admin, Manage, Bookings, Print), the measurements summary
covering overflow, clipped/offscreen elements, overlap, 44px targets,
scroll, CLS, and long-task baseline comparison, the before/after
evidence and disposition for every fixed break (or filed follow-up
link), the exact test/CI runs proving the extended heavy-data guard,
unit/component/browser suites, design-facts, DOM-diff, catalogue,
shell-served, doc-pin, link, and harness checks, the refreshed #563
living record/evidence (corrected seed description and Main
departure-date cells), the `SPEC-GATE PASS` verdict link, and the
`docs/design/*` byte-identical proof (`git diff --exit-code
docs/design`). `docs/testing/evidence/831/` is the living evidence
surface; the existing #563 directory is refreshed, not replaced.

`ROB-R1` — Residual-risk note (recorded, not guarded): this is a
layout/CSS robustness change audited in headless Chromium at 1200px
only; other browsers, other viewport widths, print-on-paper pagination,
and extreme OS font scaling stay out of this guard and rely on the
existing manual QA/print checks. Residual risk is limited to an
untested locale/zoom rendering a break that the heavy fixture does not
reproduce; the guard plus the captured evidence screenshots are the
mitigation, and a newly found break follows the same fix-or-follow-up
rule. Rollback is a single revert of the implementation PR: previous
layout CSS, heavy-data guard, evidence record, refreshed #563 images,
and re-pinned guards revert together, with no schema or stored data to
undo.

## 4. Traceability map (AC-ROB, FR-ROB, NFR-ROB to guards)

Every row is **Pending** the implementation PR's `G-ROB-*` guard; the
existing pins named in parentheses are the pre-fix baseline that the
implementation PR extends. All rows trace to the existing MVP FRs and
NFRs named in acceptance-criteria section 37 and requirements section
45.3–45.4; no row adds an MVP capability and no MVP row cites this
slice as its guard.

| Item | Required guard type | Guard and status |
|---|---|---|
| `AC-ROB-1` — isolated `hotel-lab-*` lab seeded through the public contract with ~50 rooms/all floors/all five states/floorless room, long guest/type/rate/hotel names, 30+ folio lines, 39+ audit entries, 60+ default-range bookings, 25+ accounts, long lists/selects; every read/write verified; observed counts recorded; `down -v` teardown without touching shared project | Lab record + seed summary + contract read-back evidence | **Pending** — `G-ROB-1` (`ROB-C1`); baseline lab guard `script/compose-lab-guard.sh:35-38,90-107,144-145`, evidence discipline `docs/testing/evidence/563/README.md:10-17,126-154` |
| `AC-ROB-2` — every desk surface (shell/nav, Main, Stay, Onboarding, Rooms, Book, Folio, Admin, Manage, Bookings) plus Print captured and inspected at 1200px in VI and locale-sensitive EN, recorded under `docs/testing/evidence/831/` with screenshots, measurements, seed summary, and each break | 1200px evidence record + screenshots + measurements | **Pending** — `G-ROB-2` (`ROB-C2`); baseline screen suites and evidence discipline `docs/testing/evidence/563/README.md:10-17`; `docs/testing/evidence/831/` absent on this branch |
| `AC-ROB-3` — heavy/long data wraps inside its card/cell/row/select with 0 horizontal overflow, 0 off-viewport/clipped elements, 0 overlaps, preserved readable identifying values, non-shrinking visible operable 44px controls, unchanged column counts/proportions; confirms `AC-PAR-1`..`AC-PAR-10` under heavy data | 1200px heavy-data browser guard asserting measurements + component/restyle pins unchanged | **Pending** — `G-ROB-3` (`ROB-C3`..`ROB-C8`); baseline restyle pins `app/src/shell-restyle.test.ts:100-133,162-167`, `app/src/main-restyle.test.ts:100,126,138`, `app/src/rooms-restyle.test.ts:194,257-264`, `app/src/folio-restyle.test.ts:144-151,209-215,242`, `app/src/admin-restyle.test.ts:142-154,220-261`, `app/src/book-restyle.test.ts:134,189-199,230`, `app/src/stay-restyle.test.ts:163-166,217-223,250`, `app/src/onboarding-restyle.test.ts:174-176,242-248,306-317`, `app/src/bookings-restyle.test.ts:27-39`; PR #839 draft `app/e2e/heavy-data-layout.spec.ts` is not on this spec branch |
| `AC-ROB-4` — owner-board structure/proportions hold under heavy data (Main five-lane board and six-column room map, Rooms six-column grid, Folio equal two columns, Onboarding 560px column, Admin/Manage/Bookings grids), no visible layout jump or material CLS, no long-task regression against same-screen master baseline, usable vertical page scroll with no nested trap/blocked scroll | Heavy-data browser guard + measurements vs master baseline | **Pending** — `G-ROB-4` (`ROB-C9`); baseline proportions `app/src/App.vue:741-743,873-875,1028-1030,1182-1184,1351-1360,1700-1702,1851,2226-2228,2617` and restyle suites |
| `AC-ROB-5` — layout/CSS robustness only: no behaviour, API, backend, data-model, refusal, copy/catalogue, token, route, feature, or print-output change; screen-scoped CSS only under `@media screen`; `docs/design/*` byte-identical; every #830 parity decision and recorded divergence/extra unchanged; out-of-scope breaks filed as follow-ups | Diff-scope gate + catalogue/shell/doc gates + preserved-guard re-runs | **Pending** — `G-ROB-5` (`ROB-C10`, `ROB-C8`); baseline `script/catalogue-coverage-check.sh:105-123`, `app/src/shell-styling.test.ts:79-108`, `app/src/views/PrintView.test.ts:725-745`, `docs/testing/desk-ui-parity-test-traceability.md` section 2 preserved pins |
| `AC-ROB-6` — every fixed surface covered by 1200px heavy-data Playwright guard or screenshot evidence; guard asserts no overflow/off-viewport/clipped/overlap, stable layout, operable controls; design-facts/DOM-diff green with no assertion deleted/weakened and no allowlist widened; #563 living record/images refreshed; observed counts match seed; T2 spec delta + head-quoting `SPEC-GATE PASS` before merge; single-revert rollback | Gate re-runs + evidence rule + spec-gate verdict | **Pending** — `G-ROB-6` and `ROB-E1`; baseline `app/e2e/design-facts.spec.ts:163-178,533-590`, `app/e2e/dom-diff.spec.ts:317-402,665-753,810-822`, `docs/testing/dom-diff-allowlist.md`, `docs/testing/evidence/563/README.md` |
| `FR-ROB-1` — isolated heavy-data lab seed through the public contract with the full profile, verified reads/writes, recorded observed counts matching evidence, `down -v` teardown | Lab record + seed summary + contract read-back | **Pending** — `G-ROB-1` |
| `FR-ROB-2` — all ten desk surfaces plus Print audited at 1200px VI and locale-sensitive EN with recorded counts, breaks, disposition, teardown | Evidence record + screenshots + measurements | **Pending** — `G-ROB-2` |
| `FR-ROB-3` — zero overflow, clipping, or overlap; long text and tokens wrap and stay readable; controls visible/non-shrinking/operable at 44px; column counts/proportions unchanged | Heavy-data browser guard + measurements | **Pending** — `G-ROB-3` |
| `FR-ROB-4` — preserved proportions, no visible layout jump or material CLS, no long-task regression against master baseline, usable page scroll with no nested trap | Heavy-data browser guard + measurements vs baseline | **Pending** — `G-ROB-4` |
| `FR-ROB-5` — layout/CSS-only change, screen-scoped CSS, no `@media print` change, `docs/design/*` byte-identical, every #830 parity decision and preserved divergence/extra unchanged, out-of-scope breaks filed as follow-ups | Diff-scope gate + preserved-guard re-runs | **Pending** — `G-ROB-5` |
| `FR-ROB-6` — every fixed surface covered by guard or screenshot evidence; design-facts/DOM-diff/gates green with no weakening; living record/evidence refreshed; counts match seed; spec gate and single-revert rollback recorded | Gate re-runs + `ROB-E1` + spec-gate verdict | **Pending** — `G-ROB-6` |
| `NFR-ROB-1` — measurable stability at 1200px: 0 px horizontal overflow, 0 off-viewport/clipped, 0 overlapping pairs, preserved proportions, 0 material CLS, no long-task regression, usable scroll, 100% controls at 44×44 with 0 adjacent-target overlaps | Measured guard + `measurements.json` + evidence summary | **Pending** — `G-ROB-7` (`ROB-C9`); baseline capture method `docs/testing/evidence/563/README.md:10-17`; no heavy CLS/long-task/overlap record exists at this spec head |
| No behaviour/API/schema/token/copy/print/design change gate | Diff gate: no change under `services/`, `contracts/`, `messages/`, `app/src/theme/tokens.ts`, `app/src/router.ts`, `app/src/api/client.ts`, `docs/technical/api-spec.md`, `docs/technical/schema.md`, `docs/technical/error-handling.md` beyond the section 9 boundary note, or the `@media print` blocks; `docs/design/*` byte-identical | **Pending diff gate** — `G-ROB-5`; fixed side is product spec section 1 out-of-scope list and LLD 44.5 |
| Preserved #830 parity, decisions, and app-required extras | Re-run unchanged: `AC-PAR-1`..`AC-PAR-10` closures and G-ST-1 (#567), G-BK-1 (#581), G-SH-4/D-29 (#648), G-BM-1/D-28 (#648), G-SH-5, sign-in gate/account disclosure/offline banner, app-only Manage/Bookings tabs, DailySheet line, Move room card (#647), app-only five-lane board and Main room-map, unknown-floor group, Rooms housekeeping buttons, wizard steps 2–4, recorded flow states | **Pending re-run gate** — `G-ROB-5`; preserved pins in `docs/testing/desk-ui-parity-test-traceability.md` section 2 |
| MVP no-change statement | No new MVP row, story, or FR wording move; `FR-ROB-*` and `NFR-ROB-1` are presentation-scoped obligations outside the counted capability set (requirements 45.2–45.4) | **Pending gate** — 57-row MVP coverage count stands unchanged at 57/57 and no MVP row cites this slice as its guard |
| Evidence cross-reference (`ROB-E1`) | Isolated lab seed summary/counts, teardown note, 1200px VI/EN screenshots and measurements for all ten surfaces plus Print, before/after and follow-up dispositions, gate/test runs, #563 living record/image refresh, `SPEC-GATE PASS`, and `docs/design/*` byte-identical proof | **Pending** — `docs/testing/evidence/831/` and the #563 living record are created/refreshed by the implementation PR |

Slice coverage (Refs #831): 16 rows mapped to `AC-ROB-1`..`AC-ROB-6`,
`FR-ROB-1`..`FR-ROB-6`, `NFR-ROB-1`, the no-behaviour/API/schema/
token/copy/print/design change gate, the preserved #830 parity/
decisions/extras gate, the MVP no-change statement, and `ROB-E1`. All
16 rows are **pending** the implementation PR and `G-ROB-1`–`G-ROB-7`;
no row is complete at this spec head. The slice adds no MVP
capability, so the 57-row MVP count stands unchanged at 57/57.

## 5. Implementation PR handoff checklist

1. **Lab seed and evidence (`G-ROB-1`, `G-ROB-2`).** Bring up an
   isolated `hotel-lab-*` compose lab (guard-checked, isolated project
   and volumes) and seed the section 2 heavy profile through the public
   contract only; verify reads/writes; write the observed counts to
   `docs/testing/evidence/831/seed-summary.json` and the evidence
   README (fix the draft overclaim: 39+ audit entries, never 50
   unless actually recorded). Capture VI (and locale-sensitive EN)
   1200px screenshots and measurements for shell/nav, Main, Stay,
   Onboarding, Rooms, Book, Folio, Admin, Manage, Bookings, and Print.
   For Onboarding use a second isolated unconfigured lab or the
   targeted `GetHotelConfig` route mock with the mock-consulted and
   no-redirect assertions. Tear down every lab with `down -v`, record
   the teardown note, and leave the shared `hotel-mgmt` project
   untouched.
2. **Extend the heavy-data Playwright guard (`G-ROB-3`, `G-ROB-4`,
   `G-ROB-7`).** Extend `app/e2e/heavy-data-layout.spec.ts` beyond the
   draft's 7 surfaces to all ten desk surfaces (add Stay, Book,
   shell/nav, and Onboarding via the targeted route mock) plus Print.
   Add real bounding-box checks for text/control overlap and
   adjacent-target overlap, 44×44 minimum target size for 100% of
   interactive controls, zero document/body horizontal overflow, zero
   off-viewport elements, zero clipped text/cards/controls (excluding
   only the D-29 brand ellipsis), long-token wrap readability,
   preserved board proportions for each surface, bounded selects, and
   usable page vertical scroll with no nested trap. Measure CLS,
   layout shifts, long tasks vs same-screen master baseline, and
   verify the `NFR-ROB-1` targets; write every raw measurement to
   `docs/testing/evidence/831/measurements.json` including the overlap
   probe results. Fix any layout break in screen-scoped CSS inside the
   single `@media screen` block (`app/src/App.vue:524`) — no overflow
   masking, no nested scroll trap, no column-count change, no card or
   lane removal; keep `docs/design/*`, tokens, catalogue, routes,
   contracts, services, and `@media print` blocks untouched.
3. **Gates and guards (`G-ROB-5`, `G-ROB-6`).** Run the affected app
   unit/component suite, lint, and build; run the extended
   `app/e2e/heavy-data-layout.spec.ts` at 1200px; run
   `app/e2e/design-facts.spec.ts` and `app/e2e/dom-diff.spec.ts` on a
   fresh isolated lab (with `node tests/design-facts/extract-design-facts.mjs
   --out /tmp/design-facts`) and record observed counts; keep every
   assertion and allowlist entry unchanged in meaning and never widen
   the allowlist; run `script/catalogue-coverage-check.sh`,
   `script/shell-served-check.sh`, `script/markdown-link-check.sh`,
   `script/doc-pin-check.sh` over touched docs,
   `script/harness-conventions-check.sh`, `git diff --check`, and
   `git diff --exit-code docs/design`.
4. **Living record and #563 refresh (`G-ROB-2`, `G-ROB-6`).** Refresh
   the affected `docs/testing/evidence/563/` images and README entries
   and append the dated change-log line to the #563 audit comment;
   re-capture the Main pair with the in-house departure-date cells
   (not fallback `roomDetail` secondary cells) and align the seed
   description with what is actually visible in the capture. Record
   every break as fixed here (with before/after evidence and guard or
   screenshot coverage) or filed as a follow-up with its reproduction.
5. **Evidence and gate verdict (`ROB-E1`).** Record `ROB-E1` in the
   implementation PR body: seed counts, teardown, per-surface VI/EN
   captures and measurements summary (overflow, clipped/offscreen,
   overlap, 44px targets, scroll, CLS, long-task baseline comparison),
   before/after dispositions, all gate/test runs, refreshed #563
   record, `docs/design/*` byte-identical proof, and the head-quoting
   `spec-reviewer` `SPEC-GATE PASS` verdict. Rollback is the single
   implementation PR revert. `qa-lead` re-pins every row in section 4
   and `traceability-matrix.md` section 37 with `file:line` at the
   merged head.

## 6. Exit criteria

1. Every `G-ROB-1`–`G-ROB-7` guard exists and passes at the
   implementation head (extended heavy-data guard covering all ten
   desk surfaces plus Print, evidence record under
   `docs/testing/evidence/831/`, design-facts, DOM-diff, catalogue,
   shell-served, doc-pin, link, and harness checks), with `file:line`
   pins refreshed by `qa-lead` at the merged head.
2. The `AC-ROB-1`..`AC-ROB-6`, `FR-ROB-1`..`FR-ROB-6`, and
   `NFR-ROB-1` rows in `traceability-matrix.md` section 37 flip from
   `Pending` to covered only after the implementation PR lands and
   `ROB-E1` is recorded with observed counts matching the seed.
3. Every existing guard named in section 2 keeps its meaning; no guard
   is deleted, skipped, relaxed, or allowlist-widened; every #830
   parity closure, recorded divergence, and app-required extra stands;
   `docs/design/*` is byte-identical; the 57/57 MVP coverage count
   stands unchanged; and every layout break is fixed or filed as a
   follow-up with its evidence.
