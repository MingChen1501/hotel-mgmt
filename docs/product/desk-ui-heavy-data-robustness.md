# Desk UI heavy-data layout robustness (Refs #831)

Status: active. Product-owner spec for
[issue #831](https://github.com/MingChen1501/hotel-mgmt/issues/831),
owned by `product-owner`. It records the owner directive of 2026-12-20
(decision D-49 in `docs/project/decision-log.md`), the realistic and
heavy data profile the desk screens must survive, the reader-visible
layout robustness rules as the T2 UI contract delta, the parity and
divergences preserved, guard and evidence requirements, and the sibling
role handoffs. The binding Given/When/Then done-conditions are
`AC-ROB-1`..`AC-ROB-6` in
`docs/product/acceptance-criteria.md`
[section 37](acceptance-criteria.md#37-desk-ui-heavy-data-layout-robustness-refs-831).

Tier **T2** (reader-visible layout/CSS robustness only; no product
behaviour, API, backend, data-model, refusal, copy, token, route, or
feature change). FR/NFR wording is owned by `business-analyst`, the
per-flow/LLD delta by `architect`, guard traceability and the DOM-diff
allowlist by `qa-lead`, the release/rollback note by `release-manager`,
and the gate verdict by `spec-reviewer`. No implementation lands in this
spec change.

## 1. Owner directive and scope decision

The owner directive of 2026-12-20 after the refreshed #563 audit
(issue #563 comment 6722330389; recorded as D-48 for board parity) is:
"Không chấp nhận gần như giống, cần giống 100% và giao diện mượt khi có
dữ liệu đổ vào, không bị vỡ." (English: "Nearly identical is not
acceptable; it must be 100% identical, and the interface must stay
smooth when data flows in without breaking."). D-48 closed the eight
app-vs-board parity gaps on example data. Issue #831 is the follow-up
robustness audit under the same directive: the desk screens have not
been audited for layout stability under realistic and heavy data loads.
The owner decision recorded here (D-49) is that every desk screen at
1200px stays smooth, readable, and unbroken under the heavy data profile
in section 2, with layout-only fixes where breaks are found.

In scope:

- Bring up an isolated `hotel-lab-*` compose lab (guard-checked,
  isolated project and volumes, `down -v` after capture) and seed the
  realistic plus heavy data profile in section 2 through the public
  contract only.
- Capture and inspect every desk surface at 1200px in VI (and EN where
  layout is locale-sensitive) for the breaks listed in section 3, and
  record the result with screenshots, measurements, and the seed record.
- Fix every layout break found under this scope with layout/CSS-only
  changes, and cover it with a guard or screenshot evidence.
- Keep the design-facts and DOM-diff gates in place and green, with no
  guard deleted, weakened, or allowlisted wider, and keep every recorded
  owner-requested/decided divergence and app-required extra unchanged.
- Keep `docs/design/*` read-only and byte-identical.

Out:

- Product behaviour, API, backend, data-model, refusal, copy, catalogue
  key, token, route, feature, or print-output changes beyond layout/CSS
  robustness needed to prevent breaks. A break that needs any of these
  is filed as a follow-up, never fixed here.
- New features, new tabs or screens, or re-opening the #563 parity gap
  closures or the #830 board-parity decisions (D-48).
- Editing the owner design files under `docs/design/` (read-only).

## 2. Heavy data profile and isolated lab discipline

The lab and seed are the evidence baseline for the audit and the guard:

- **Isolated lab.** One or more compose labs under a `hotel-lab-*`
  project with isolated volumes, guard-checked before use, never the
  shared `hotel-mgmt` project or its volumes, and torn down with
  `down -v` after capture. The onboarding first-run state may use a
  second isolated unconfigured lab or locally answered boot config, the
  same evidence pattern the #563 record uses.
- **Seed through the public contract only.** Every room type, room,
  rate plan, price, guest, booking, stay, folio line, payment, staff
  account, and config value is written through the documented API
  contract, never by direct SQL or seed-file injection. Every seeded
  read/write is verified through the public contract, and the seed
  profile with observed counts is recorded with the evidence.
- **Realistic plus heavy profile.** The seed must include at least:
  - about 50 rooms across multiple floors plus at least one room with no
    floor assignment, covering all five display states (ready, occupied,
    needs cleaning, awaiting inspection, out of service);
  - long guest names, including Vietnamese diacritics and at least one
    long unbroken token, on many guests (for example 60+ guests);
  - long room-type names, long rate-plan names, and long hotel-facing
    names where the screen displays the hotel's own configured name;
  - many folio lines on one folio (at least 30 charge/payment lines in
    one open or settled stay folio);
  - many audit entries on the Admin audit read (at least 39; the guard
    fixture may exercise 50);
  - long lists on the desk surfaces (for example 60+ bookings inside the
    Booking management default seven-night range, 25+ staff accounts,
    long in-house/arrival/departure lists, and long selects such as the
    Print stay select and Stay/Book guest or room-type selections).

Observed counts in the evidence must match the recorded seed; no claim
may exceed what the seed or guard fixture actually recorded (for example
do not report 50 audit rows if the lab seed recorded 39).

## 3. Screen coverage and no-break criteria

All desk surfaces are in scope and each is captured, inspected, and
recorded at 1200px content width in VI, and in EN where layout is
locale-sensitive:

- shell/nav chrome;
- Main;
- Stay;
- Onboarding (first-run wizard state);
- Rooms;
- Book;
- Folio;
- Admin;
- Manage;
- Bookings.

Print is not one of the ten audited desk screens, but shared layout CSS
must not leak into print: print rules and printed output stay unchanged,
and if a shared rule also touches the Print view its 1200px render is
captured and checked alongside the ten screens.

A screen passes the 1200px heavy-data check when all of the following
hold under the section 2 profile:

- **No overflow.** The page/body has no horizontal overflow at 1200px;
  no content sits outside the viewport horizontally; every card, table,
  row, grid column, and control stays inside the 1200px content width.
- **No clipped or overlapping text.** No text is cut off by an
  `overflow: hidden`/`clip` container or fixed width, and no text or
  control overlaps another text, card, cell, or control. Long guest,
  room-type, rate-plan, hotel, charge-item, config, and audit text wraps
  inside its card, cell, row, or select instead of expanding the layout
  or being ellipsized away; the identifying value stays readable.
- **Cards and tables stay intact.** The owner-board structure and column
  proportions hold — for example Main's shared five-lane room board and
  six-column room map, Rooms' six-column room-card grid, Folio's equal
  two-column charges/payments layout, the Onboarding `560px` column, and
  the Admin/Manage/Bookings card and row grids — with row action
  buttons, tabs, selects, and the locale pill fully visible,
  non-shrinking, legible, and operable (the `44px` touch target rule
  still holds).
- **No layout jumps on load.** Heavy reads complete without a visible
  layout jump: no material cumulative layout shift on load and no
  long-task regression against the same screen's master baseline.
- **Usable scrolling.** The page scrolls vertically as normal under long
  lists and many folio or audit rows, with no nested scroll trap and no
  blocked or unusable scroll.

When a screen fails, the finding is recorded with the measured break
and the screenshot before the fix and after the fix (or the filed
follow-up when out of scope).

## 4. Reader-visible layout rules (T2 UI contract delta)

### 4.1 Layout shell and navigation scope

One unchanged shell wraps every route: the same teal header, the same
nine-tab nav and route set, the same sign-in gate, account disclosure,
and locale pill, and the same Onboarding slim setup header exception
from #830 (D-48). No tab, route, or nav control is added, removed, or
reordered. The long configured hotel name wraps or shrinks within the
brand area without expanding the header or clipping a nav control, and
the D-29 narrow-band spacing rule holds below `1280px`.

### 4.2 Component mapping per pattern

The fixes are layout rules on the existing components, not new
components or a visual redesign:

- **Grid and flex containers.** Grid/flex children carry a zero minimum
  size so a long word cannot widen a column, and long strings wrap
  inside their own cell, card body, row, or select (breaking long
  unbroken tokens where needed). Column counts and board proportions do
  not change to avoid a break.
- **Main.** Plain two-cell stay rows wrap both cells inside the card;
  the app-only five-lane room board and the Main room-map section keep
  their lane/column counts inside 1200px; long guest or room-type text
  does not widen a lane or squeeze a card action.
- **Rooms.** The six-column room-card grid keeps its board proportions
  (`repeat(6, 1fr)` or equivalent); card bodies and notes wrap long
  room-type and guest text; the status chip and housekeeping buttons
  stay inside each card and visible.
- **Folio.** The charges and payments cards keep their equal two-column
  grid (`1fr 1fr`); the long open-folio guest/room title and long charge
  items wrap so the charges column does not expand and squeeze the
  payments column; amounts stay readable.
- **Admin and Manage.** Long names, section headings, config summary
  values, and plan/room-type names wrap inside their cards; row action
  buttons and save controls do not shrink or clip.
- **Bookings.** The row grid keeps its columns; long guest, reference,
  room-type, and state text wraps inside its cell; the row action and
  the detail values wrap without widening the list or detail.
- **Book and Stay.** Long guest, room-type, and room numbers in selects
  and rows wrap or fit inside their controls without widening the
  columns; the Book date fields/calendar and the Stay panels keep their
  layout and controls non-shrinking.
- **Shell/nav and Onboarding.** Long brand/hotel names, nav labels,
  setup-header label, locale pill, and account disclosure stay inside
  the header row without overflow or clipping.
- **Print.** Any shared rule affected by these fixes stays bounded to
  its column; print rules, page setup, and printed output stay
  unchanged.

### 4.3 Design-token scope

Zero new tokens and zero token-value changes: the token set in
`docs/product/desk-ui-design-rollout.md` section 3 and
`docs/product/desk-ui-pixel-faithful-restyle.md` section 3 stands, and
`app/src/theme/tokens.ts` is untouched. Fixes use the existing spacing,
sizing, and layout values only.

### 4.4 States in plain words

No new state, sentence, or catalogue key is introduced. The existing
loading, empty, error, refusal, and success sentences stay exactly as
written in both locales. Long data must not silently truncate away a
guest/room-type/rate/charge identity or a required action label; values
wrap and stay readable. If a fix would need new copy, the copy change is
out of scope and filed as a follow-up.

### 4.5 Print rules

Unchanged. Screen-scoped fixes live under the screen media rule and must
not alter print CSS, print route templates, page breaks, or printed
values. No print output change ships with this issue.

### 4.6 No behaviour change

No operation, route, request or response field, status set, error
envelope, catalogue key, schema, migration, stored value, event,
lifecycle state, dependency, or feature changes. PrimeVue remains a
logic carrier where it already is; only screen-scoped layout CSS and
test/evidence files change.

## 5. Preserved parity, decisions, and extras

- The #830 board-parity decisions (D-48) and `AC-PAR-1`..`AC-PAR-10`
  stand unchanged: Manage's numbered `h2` headings, Main's separate
  awaiting-inspection card and headerless two-cell rows, Main's
  `Làm mới` / `Phòng ngừng sử dụng` copy, Onboarding's setup header,
  Rooms' bare chip labels, Stay's conditional check-in status line, and
  Admin's curated three-row config summary remain exactly as closed.
- Every recorded owner-requested/decided divergence and app-required
  extra remains: G-ST-1 reviewer role select (#567), G-BK-1 app-localized
  Book DatePicker (#581), G-SH-4 narrow nav spacing (D-29 / #648),
  G-BM-1 / D-28 booking decisions (#648), G-SH-5 with `docs/design/*`
  read-only and byte-identical, the sign-in gate and account
  disclosure, the offline banner, the app-only Manage and Bookings tabs,
  the DailySheet cross-check line, the Move room card (#647 / D-27), the
  app-only five-lane room board and Main room-map section, the
  unknown-floor group and Rooms housekeeping buttons, wizard steps 2–4,
  and the recorded flow states.
- A layout fix must not undo parity or an extra (for example removing a
  card, hiding a column, or dropping a nav label to avoid overflow). If
  a break and a recorded decision conflict, the `product-owner` decides
  the resolution before implementation.

## 6. Guard and evidence requirements

- **Lab evidence record.** A record under `docs/testing/evidence/831/`
  (README plus VI/EN 1200px screenshots for every audited surface,
  measurements, seed summary, and the teardown note for each isolated
  `hotel-lab-*` lab) shows each screen's state under the heavy profile.
  The result for every screen is recorded, including the observed seed
  counts and any break found and its disposition. Both labs are torn
  down with `down -v`; the shared `hotel-mgmt` project is untouched.
- **Heavy-data guard.** A Playwright guard renders the heavy-data fixture
  at 1200px and asserts no document/body horizontal overflow, no
  off-viewport or clipped element, no overlap, stable layout with no
  material layout shift/long-task regression, and operable controls. It
  covers at minimum every surface changed by the layout fixes (for
  example Main, Rooms, Folio, Admin, Manage, Bookings, and Print when
  touched) and extends to Stay, Book, and the shell where practical.
  Surfaces covered by screenshot evidence alone are named in the
  evidence record.
- **Existing gates stay green.** The design-facts and DOM-diff gates
  remain in place and green with no assertion deleted or weakened and no
  allowlist entry widened; any structural pin update is a re-pin to the
  as-built layout, never a relaxation. `script/catalogue-coverage-check.sh`
  stays green (no copy change expected), `script/shell-served-check.sh`
  and doc-pin/link checks stay green for touched docs, and
  `docs/design/*` stays byte-identical.
- **Living record refresh.** The implementation PR refreshes the
  affected #563 living-record entries and evidence images for the
  screens it changes, in the same PR, and records each finding as fixed
  here or filed as a follow-up.
- **Out-of-scope follow-up.** A discovered break that needs behaviour,
  API, backend, data-model, copy, token, or feature change is filed as a
  follow-up with its screenshot and reproduction, not fixed in this
  scope.

## 7. Acceptance mapping (issue #831)

| Issue #831 criterion | Evidence in this spec |
|---|---|
| Isolated `hotel-lab-*` lab seeded with the realistic/heavy profile through the public contract, verified, torn down with `down -v` | Section 2; `AC-ROB-1`; lab evidence record in section 6 |
| Every desk screen (shell/nav, Main, Stay, Onboarding, Rooms, Book, Folio, Admin, Manage, Bookings) checked at 1200px for overflow, clipped/overlapping text, broken cards/tables, layout jumps, and unusable scroll, with screenshots | Section 3; `AC-ROB-2`..`AC-ROB-4`; section 6 evidence record |
| Every layout break fixed in this PR (or filed as follow-up if out of scope) and covered by a guard or screenshot evidence | Section 3; section 4; `AC-ROB-3`, `AC-ROB-4`, `AC-ROB-6`; section 6 guard and evidence |
| T2 spec delta and `spec-reviewer` gate satisfied; no product behaviour change beyond layout robustness | Section 1; section 4; `AC-ROB-5`, `AC-ROB-6`; section 8 handoffs |
| Design-facts and DOM-diff gates remain green, no guard weakened, preserved divergences kept | Section 5; section 6; `AC-ROB-5`, `AC-ROB-6` |
| Rollback is a single revert with no backend or data change | Section 9; `AC-ROB-6` |

## 8. Spec handoffs (sibling roles before implementation merges)

- **`business-analyst`** — FR/NFR delta against the existing FRs and
  NFRs (`FR-DSP-*`, `NFR-DSP-3`, `NFR-DSP-4`, `NFR-I18N-1`, plus the
  per-screen FRs named in `AC-ROB-*`) covering heavy-data layout
  robustness and smoothness across the ten desk screens and no-change
  statements for behaviour/API/print; no new MVP capability or story.
- **`architect`** — UI contract/LLD/HLD delta for the layout-only
  robustness rules, the per-flow render-and-rollback diagram, and any
  LLD/doc pin refresh if layout CSS lines move; no data-model or
  contract change.
- **`qa-lead`** — test traceability spec (cases and guard registry for
  the heavy-data guard and screenshot evidence rule), traceability
  matrix update, and DOM-diff allowlist note; keep the existing parity
  traceability rows green and do not widen guards.
- **`release-manager`** — release-note and rollback entry for the
  layout-only heavy-data robustness fixes; no deployment or environment
  delta.
- **`spec-reviewer`** — one head-quoting `SPEC-GATE PASS` verdict on the
  implementation PR before it merges.

## 9. Rollback

Revert the single implementation PR. No schema, migration, stored data,
API contract, catalogue, or deployment surface is involved, so reverting
restores the previous layout CSS and evidence/tests with no data repair
or backend rollback.

<!-- ao-role: product-owner -->
Role: product-owner · AO session hotel-mgmt-1437
