# #831 heavy-data desk layout robustness audit — evidence

Audit record for
[issue #831](https://github.com/MingChen1501/hotel-mgmt/issues/831)
(`[test] Audit desk screen robustness under realistic heavy data loads`,
`risk-low`, `test`). The owner directive (2026-12-20) requires every
desk screen to stay smooth and unbroken at the 1200px desk-kiosk width
when realistic and heavy data arrives: no horizontal overflow, no
clipped or overlapping text, no broken cards/tables, no layout jumps,
and usable scrolling.

## Lab and heavy seed (through the public contract)

- Stack: isolated `hotel-lab-1445` compose lab, proxy host port
  `18095`, `script/compose-lab-guard.sh` checked before every mutating
  compose call, `down -v` after capture. The shared `hotel-mgmt` lab
  was never touched.
- Deployment set applied from a temporary lab-only copy of
  `hotel.example.json` (`Lab 1445 Grand Riverside Hotel & Conference
  Centre`, `LAB1445-001`), then extended through `UpdateHotelConfig`
  with the 94-character hotel name
  `Lab 1445 Grand Riverside Hotel & Conference Centre - Chi Nhánh
  Trung Tâm Thành Phố Hồ Chí Minh`, a long address, and long
  cancellation wording.
- Heavy data seeded through the public contract and verified through
  contract reads (raw read-back in
  [`seed-summary.json`](seed-summary.json)):
  - 6 room types, the longest a 97-character Vietnamese name
    (`Phòng Deluxe Hướng Sông & Ban Công Riêng Kèm Bữa Sáng Buffet Cho
    Hai Người Lớn Và Trẻ Em`).
  - 50 rooms total (49 across floors 1-8 plus one floorless room),
    with all five display states populated: 24 occupied, 10
    vacant-dirty, 5 vacant-clean, 8 vacant-inspected, 3 out-of-order.
  - 4 rate plans with 40-60 character names
    (`Giá Linh Hoạt Mùa Cao Điểm Cuối Tuần Có Bữa Sáng`,
    `Corporate Negotiated Rate With Breakfast and Airport Shuttle`,
    etc.), long descriptions, and nightly prices for every room type
    over a 49-night window.
  - 64 guests with long Vietnamese diacritic names, the longest 190
    characters, plus one unbroken 188-character token, and near-limit
    contact/notes payloads.
  - 72 bookings: 60 inside the booking register's default seven-night
    range (30 today, 25 tomorrow, 5 cancelled) plus 12 in a later
    window; 27 checked in today, 24 in house and 3 checked out today.
  - One heavy folio with 38 charge lines and 12 payment lines (50
    ledger lines, long item names); every other in-house stay carries
    a room charge.
  - 25 configured staff accounts in total (the boot owner plus 24
    long-name staff accounts with 110-character display names and long
    sign-in identities), and the contract read-back recorded **39**
    audit entries (`QueryAuditLog` with limit 50 returns every stored
    entry). The deterministic guard fixture exercises 50 mocked audit
    rows; the observed lab seed is 39, and no claim in this record
    exceeds the seed.
- Onboarding was audited on the unconfigured route state using the
  same targeted `GetHotelConfig` route mock as the design-facts gate
  (step 1 long hotel name; step 2 controls; both locales), because a
  configured hotel redirects `/onboarding` away.
- Print uses the same heavy in-house stays/folio as Folio.

## Result at 1200px (VI and EN)

Every surface was captured with Playwright Chromium 1.64.1 at a
1200×1000 viewport in `vi` (`vi-VN` browser locale) and `en`
(`en-US`), with the app locale set through the
`hotel-mgmt.desk.locale` key. Measurements record document/body
overflow, clipped and off-screen elements, real bounding-box
overlap probes (text/text, text/control, adjacent targets), interactive
control counts and sizes, long-token wrap checks, page scrollability,
layout-shift entries/CLS, long tasks, and the same-screen master
baseline (`origin/master` `fc69f5c` built app served against the same
heavy seed). Raw data is in [`measurements.json`](measurements.json);
screenshots are in [`vi/`](vi/) and [`en/`](en/).

Measured after the fixes (both locales):

| Screen | VI capture | EN capture | Overflow / clipped / off-screen / overlaps | Controls ≥ 44px | CLS (VI / EN) | Max long task VI / EN (master baseline) | Page scroll |
|---|---|---|---|---|---|---|---|
| Shell/nav + Main | [`vi/main.png`](vi/main.png), [`vi/shell-nav-clip.png`](vi/shell-nav-clip.png) | [`en/main.png`](en/main.png), [`en/shell-nav-clip.png`](en/shell-nav-clip.png) | 0 / 0 / 0 / 0 | 79/79, 79/79 | 0 / 0.0012 | 90 / 86 ms (98 / 96 ms) | 20296 / 20253 px |
| Stay | [`vi/stay.png`](vi/stay.png) | [`en/stay.png`](en/stay.png) | 0 / 0 / 0 / 0 | 21/21, 21/21 | 0.013 / 0.007 | 56 / 60 ms (72 / 61 ms) | 1030 / 1016 px |
| Rooms | [`vi/rooms.png`](vi/rooms.png) | [`en/rooms.png`](en/rooms.png) | 0 / 0 / 0 / 0 | 28/28, 28/28 | 0.0001 / 0.0013 | 59 / 57 ms (61 / 69 ms) | 4356 / 4486 px |
| Book | [`vi/book.png`](vi/book.png) | [`en/book.png`](en/book.png) | 0 / 0 / 0 / 0 | 21/21, 21/21 | 0.0009 / 0.0038 | 71 / 91 ms (75 / 83 ms) | 1016 / 1016 px |
| Folio | [`vi/folio.png`](vi/folio.png) | [`en/folio.png`](en/folio.png) | 0 / 0 / 0 / 0 | 23/23, 23/23 | 0 / 0.0012 | 58 / 61 ms (64 / 67 ms) | 2491 / 2491 px |
| Admin | [`vi/admin.png`](vi/admin.png) | [`en/admin.png`](en/admin.png) | 0 / 0 / 0 / 0 | 69/69, 69/69 | 0 / 0.0012 | 63 / 78 ms (88 / 73 ms) | 4484 / 4484 px |
| Manage | [`vi/manage.png`](vi/manage.png) | [`en/manage.png`](en/manage.png) | 0 / 0 / 0 / 0 | 185/185, 185/185 | 0 / 0.0012 | 70 / 75 ms (94 / 76 ms) | 6073 / 6073 px |
| Bookings | [`vi/bookings.png`](vi/bookings.png) | [`en/bookings.png`](en/bookings.png) | 0 / 0 / 0 / 0 | 65/65, 65/65 | 0.017 / 0.0209 | 71 / 78 ms (77 / 115 ms) | 10666 / 10666 px |
| Print | [`vi/print.png`](vi/print.png) | [`en/print.png`](en/print.png) | 0 / 0 / 0 / 0 | 34/34, 34/34 | 0 / 0.0012 | 90 / 88 ms (113 / 104 ms) | 5968 / 5968 px |
| Onboarding step 1/2 | [`vi/onboarding.png`](vi/onboarding.png), [`vi/onboarding-step2.png`](vi/onboarding-step2.png) | [`en/onboarding.png`](en/onboarding.png), [`en/onboarding-step2.png`](en/onboarding-step2.png) | 0 / 0 / 0 / 0 | 5/5 and 10/10 both locales | 0 / 0 | 84 / 79 ms (108 / 80 ms) | 1016 / 1016 px |

All measurements meet `NFR-ROB-1` targets: 0 px horizontal overflow,
0 clipped elements, 0 off-screen elements, 0 overlap findings
(text/text, text/control, adjacent targets), 100% of interactive
controls at least 44×44 CSS px, 0 material CLS (all below the 0.1
boundary), no long-task regression over 20% against the same-screen
master baseline (largest ratio 1.10, 91 ms vs 83 ms on EN Book), no
long task above 200 ms, and page-level vertical scrolling works with no
nested scroll trap. The only excluded clipped element is the recorded
D-29 shell brand ellipsis (`brandEllipsis` in `measurements.json`).
Every screen reports `nestedScrollTrap: []`, `scrollable: true`, and
`scrollTest.scrolledY > 0` where the document is taller than the
viewport.

## Findings fixed

The master baseline (`fc69f5c`, same heavy seed) recorded the breaks
below; the after values are in the table above and
`measurements.json`:

1. **Main — 803 px horizontal overflow (document width 2003 px) in
   both locales, 77 text overlaps, 54 controls under 44px.** Long
   unbroken guest names in the headerless two-cell stay tables widened
   the table and both card columns; the app-only five-lane room board
   and room-map section had no contained grid; the room-map links were
   under the 44px target. Fix: `#shell` long-text wrapping, zero-minimum
   card/list/table items, the five-lane board and six-column room-map
   grids with zero-minimum items, and 44px inline-flex targets on the
   room-map links. The static shell brand ellipsis (D-29) is preserved.
2. **Rooms — 980 px (VI) / 1075 px (EN) overflow, 40 off-screen
   elements.** The six-column room-card grid tracks expanded to
   min-content width for 97-character room-type names and 190-character
   guest names. Fix: zero-minimum grid items and card bodies plus
   long-token wrapping on the type/note lines while preserving
   `repeat(6, 1fr)`.
3. **Folio — 725 px (VI) / 740 px (EN) overflow, 26 off-screen
   elements; payments card squeezed unusable.** The long folio title
   expanded the left `1fr` track and collapsed the right `1fr` column.
   Fix: zero-minimum `folio-layout` columns, wrapping line items, and a
   non-shrinking amount.
4. **Admin — 40 clipped row-action buttons (VI/EN), CLS 0.2357 /
   0.2374.** Row buttons shrank (`scrollWidth` 56-60 px vs
   `clientWidth` 47-48 px) beside long display names, and the lower
   grid shifted off-screen when the user list arrived. Fix:
   flexing/wrapping first column, non-shrinking select/button rules,
   and screen-scoped unpainted lower grid until the user list or error
   renders.
5. **Manage — 10 clipped row-action buttons (VI/EN), CLS 0.103+ /
   0.106+.** Edit buttons shrank beside long room-type names and the
   list grew after load. Fix: `manage-row-main` flex/min-width/wrap,
   non-shrinking row actions, zero-minimum room-row cells, and
   unpainted sections while `manage-loading` is present.
6. **Bookings — 451 px overflow, 7 text/control overlaps, clipped
   row-open button.** The unbroken guest token expanded the first grid
   column and the row-open button (scrollWidth 1600 vs clientWidth
   233). Fix: zero-minimum grid cells, wrapping row action and detail
   `dd` values, and preserved eight-column row grid.
7. **Print — 542 px (VI) / 579 px (EN) overflow, controls under 44px.**
   The in-house stay select expanded to the longest guest option label
   and the native inputs stayed at 40px height. Fix: bounded full-width
   Print labels/inputs/selects and full-width tables; `#shell .p-button`
   carries `min-width: 44px` alongside the existing `min-height`.
8. **Shell/nav and Onboarding 44px targets.** The narrow `In` tab
   (39px wide), the `VI`/`EN` locale pill buttons (31/36px wide), and
   the bare step-1 hotel-name input (40px high) were below 44×44. Fix:
   `min-width: 44px` on nav items and locale pill buttons and 44px
   minimum height on Onboarding inputs/selects; the header remains a
   60px single row with D-29 spacing.
9. **Main/Admin load shift (CLS 0.33 / 0.24 baseline).** Async heavy
   rows replaced the loading/empty state, pushing cards and the board
   off-screen. Fix: while the existing loading state is active, Main
   cards and following sections and Manage sections stay laid out but
   unpainted; Admin's lower grid stays unpainted until the user list
   (or an error) renders. No read, timer, copy, height cap, scroll
   trap, or behaviour change was added; existing loading/error/empty
   states remain.

Stay and Book already wrapped long names without overflowing; their
screens are captured in this evidence set for completeness. The
subject/verb layout, design tokens, copy, routes, hooks, API calls,
and product behaviour are unchanged; `docs/design/*` is byte-identical.

## Guard

The regression guard is
[`app/e2e/heavy-data-layout.spec.ts`](../../../../app/e2e/heavy-data-layout.spec.ts).
It signs in through the real gate, intercepts the desk reads with
deterministic heavy fixtures (50 rooms total: 49 across floors 1-8 plus
one floorless room, long Vietnamese guest names including the unbroken
token, long room-type/rate-plan names, 38 charge + 12 payment folio
lines, 60 calendar bookings (50 rendered rows under the app's 50-row
register cap), 25 accounts, 50 audit rows, long print/stay/book/manage
select options), and runs at a 1200px viewport in both `vi` and `en`
(14 tests). For every audited surface — shell/nav, Main, Stay, Onboarding
(targeted unconfigured `GetHotelConfig` mock with consulted/no-redirect
assertions), Rooms, Book, Folio, Admin, Manage, Bookings — plus Print,
it asserts:

- document/body horizontal `scrollWidth <= innerWidth`;
- zero visible elements past the viewport;
- zero clipped/cut-off text or controls (`overflow: hidden|clip`,
  `text-overflow: ellipsis`; only the D-29 brand ellipsis excluded);
- zero text/text, text/control, and adjacent-target bounding-box
  overlaps via a real intersection probe;
- long-token wrapping (`overflow-wrap: anywhere`) on rendered
  identifying values;
- preserved board proportions and grid column counts (Main three-card
  grid, five-lane board, six-column room map; Rooms `repeat(6, 1fr)`;
  Folio two equal columns; Stay two equal panels; Book `1.3fr 1fr` and
  four-field stay grid; Onboarding 560px column; Admin `1.2fr 1fr` and
  `1fr 1fr`; Manage `1.4fr 1fr` and seven-column nightly grid;
  Bookings eight-column row);
- bounded selects/inputs inside their column and 100% of interactive
  controls at least 44×44 with 0 adjacent-target overlaps;
- usable page-level vertical scroll (scroll to bottom works) with no
  nested scroll trap;
- CLS below 0.1, no long task over 200 ms, and max long task within
  1.2× the recorded per-screen/locale master baseline (`measurements.json`).

The guard is backed by the product spec
`docs/product/desk-ui-heavy-data-robustness.md` and the test
traceability spec
`docs/testing/desk-ui-heavy-data-robustness-test-traceability.md`;
measured fixture/lab values are published in `measurements.json`.

## #563 living record refresh

Affected `docs/testing/evidence/563/` images and the #563 audit record
were refreshed in the same change from a fresh isolated
`hotel-lab-1445-gates` lab (proxy host port 18096, guard-checked,
`down -v` after capture) with the example seed through the public
contract: room types `Standard Double`, `Deluxe`, `Suite`; rooms
`101`/`102`/`201`/`202`/`203`/`301`/`302`; rate plan `Giá chuẩn`;
guests `Nguyễn Văn An`, `Lê Minh`, `Phạm Quốc Bảo`, `Trần Thu Hà`;
`Nguyễn Văn An` in `P.201` and `Lê Minh` in `P.202` with reservations
`2026-12-19`–`2026-12-21` (so the `QueryCalendar` day read returns
their departure dates), `Lê Minh` with a `3.600.000 đ` charge and
`1.800.000 đ` cash payment, `Trần Thu Hà` checked out today from
`P.301`, `302` out of order with the block note, and only the boot
owner staff account (14 audit entries). The contract-reported lists
are 3 arrivals (the two in-house stays plus the checked-out stay whose
actual arrival was today), 2 in house, 1 departure. The refreshed Main
pairs therefore show the design's per-row departure-date secondary
cells (`đến 21/12` / `until 12/21`) rather than fallback room labels;
`docs/testing/evidence/563/README.md` records the seed and captures.
Refreshed images: `side-by-side-Main-{vi,en}.png`,
`side-by-side-Rooms-{vi,en}.png`, `side-by-side-Folio-{vi,en}.png`,
`side-by-side-Admin-{vi,en}.png`, `side-by-side-Book-{vi,en}.png`,
`side-by-side-Stay-vi.png`, `side-by-side-Onboarding-{vi,en}.png`,
`side-by-side-shell-nav-vi.png`, `manage-{vi,en}.png`, and
`bookings-vi.png`. `docs/design/*` was read-only and byte-identical
throughout.

## Verification

- `cd app && npm test -- --maxWorkers=2` — 33 files, 616 tests pass.
- `cd app && npm run lint` — 0 errors (196 pre-existing warnings).
- `cd app && npm run build` — `vue-tsc --noEmit && vite build` green.
- `npx playwright test heavy-data-layout.spec.ts` (1200px, `vi` + `en`)
  against isolated `hotel-lab-1445` — 14/14 pass.
- `npx playwright test design-facts.spec.ts dom-diff.spec.ts` with
  `DESIGN_FACTS_DIR=/tmp/design-facts` on isolated
  `hotel-lab-1445-gates` — 59/59 pass (30/30 design-facts and 29/29
  DOM-diff; no guard weakened and no allowlist widened).
- `script/catalogue-coverage-check.sh`, `script/shell-served-check.sh`,
  `script/markdown-link-check.sh`, `script/doc-pin-check.sh` over the
  touched docs, `script/harness-conventions-check.sh`, and
  `git diff --check` — green.
- `git diff --exit-code docs/design` — byte-identical owner design
  files.
- Both isolated labs (`hotel-lab-1445` for the heavy audit and
  `hotel-lab-1445-gates` for the living-record refresh/gates) were
  torn down with `down -v` after capture (guard-checked); the shared
  `hotel-mgmt` project was untouched.

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1445
