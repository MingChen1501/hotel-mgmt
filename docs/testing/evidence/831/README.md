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

- Stack: isolated `hotel-lab-1435` compose lab, proxy host port
  `18085`, `script/compose-lab-guard.sh` checked before every mutating
  compose call, `down -v` after capture. The shared `hotel-mgmt` lab
  was never touched.
- Deployment set applied from a temporary lab-only copy of
  `hotel.example.json` with a 94-character hotel name
  (`Lab 1435 Grand Riverside Hotel & Conference Centre - Chi Nhánh
  Trung Tâm Thành Phố Hồ Chí Minh`), later extended with a long hotel
  address and cancellation wording through `UpdateHotelConfig`.
- Heavy data seeded through the public contract (verified through the
  contract reads; raw read-back in
  [`seed-summary.json`](seed-summary.json)):
  - 6 room types including 97-character Vietnamese names
    (`Phòng Deluxe Hướng Sông & Ban Công Riêng Kèm Bữa Sáng Buffet Cho
    Hai Người Lớn Và Trẻ Em`, `Suite Gia Đình Góc Phố ...`, etc.).
  - 50 rooms across floors 1-8 plus one floorless room, with all five
    states populated (24 occupied, 10 vacant-dirty, 5 vacant-clean,
    8 vacant-inspected, 3 out-of-order).
  - 4 rate plans with 40-60 character names
    (`Giá Linh Hoạt Mùa Cao Điểm Cuối Tuần Có Bữa Sáng`,
    `Corporate Negotiated Rate With Breakfast and Airport Shuttle`,
    etc.), long descriptions, and nightly prices for every room type
    over a 49-night window.
  - 64 guests with long Vietnamese diacritic names (190 chars, plus one
    unbroken 188-char token) and near-limit contact/notes payloads.
  - 72 bookings: 60 in the booking register's default 7-night range
    (30 today, 25 tomorrow, 5 cancelled) plus 12 in a later window;
    27 checked in today, 24 in house and 3 checked out today.
  - One heavy folio with 38 charge lines and 12 payment lines
    (50 ledger lines, long item names); every other in-house stay
    carries a room charge.
  - 25 configured staff accounts with 110-character display names and
    long sign-in identities (later 24 test accounts + owner), plus a
    50-row audit read.
- Onboarding was audited on the unconfigured route state using the
  same targeted `GetHotelConfig` route mock as the design-facts gate
  (step 1 long hotel name; step 2 controls; both locales), because a
  configured hotel redirects `/onboarding` away.
- Print uses the same heavy in-house stays/folio as Folio (the Print
  screen was added to the audit by the orchestrator note).

## Result at 1200px (VI and EN)

Every screen was captured with Playwright Chromium 1.64.1 at a 1200px
viewport in `vi` and `en` (locale set via the app's
`hotel-mgmt.desk.locale` key), and measured for document/body
horizontal overflow, clipped or hidden-overflow text, elements past
the viewport, load/long-task timing, and layout-shift entries. Raw
measurements are in [`measurements.json`](measurements.json); the
screenshots are in [`vi/`](vi/) and [`en/`](en/).

| Screen | VI capture | EN capture | Horizontal overflow after fix | Clipped after fix |
|---|---|---|---|---|
| Shell/nav + Main | [`vi/main.png`](vi/main.png), [`vi/shell-nav-clip.png`](vi/shell-nav-clip.png) | [`en/main.png`](en/main.png), [`en/shell-nav-clip.png`](en/shell-nav-clip.png) | 0 / 0 px | only the recorded shell brand ellipsis (D-29) |
| Stay | [`vi/stay.png`](vi/stay.png) | [`en/stay.png`](en/stay.png) | 0 / 0 px | only brand ellipsis |
| Rooms | [`vi/rooms.png`](vi/rooms.png) | [`en/rooms.png`](en/rooms.png) | 0 / 0 px | only brand ellipsis |
| Book | [`vi/book.png`](vi/book.png) | [`en/book.png`](en/book.png) | 0 / 0 px | only brand ellipsis |
| Folio | [`vi/folio.png`](vi/folio.png) | [`en/folio.png`](en/folio.png) | 0 / 0 px | only brand ellipsis |
| Admin | [`vi/admin.png`](vi/admin.png) | [`en/admin.png`](en/admin.png) | 0 / 0 px | only brand ellipsis; no clipped row action |
| Manage | [`vi/manage.png`](vi/manage.png) | [`en/manage.png`](en/manage.png) | 0 / 0 px | only brand ellipsis; no clipped row action |
| Bookings | [`vi/bookings.png`](vi/bookings.png) | [`en/bookings.png`](en/bookings.png) | 0 / 0 px | only brand ellipsis |
| Print | [`vi/print.png`](vi/print.png) | [`en/print.png`](en/print.png) | 0 / 0 px | only brand ellipsis |
| Onboarding (step 1/2) | [`vi/onboarding.png`](vi/onboarding.png), [`vi/onboarding-step2.png`](vi/onboarding-step2.png) | [`en/onboarding.png`](en/onboarding.png), [`en/onboarding-step2.png`](en/onboarding-step2.png) | 0 / 0 px | 0 |

Observed load timing after the fixes (Chromium, local lab): navigation
to loaded screen 87-321 ms, longest main-thread task 68-270 ms, no
horizontal overflow in either locale. Layout-shift entries on Main
(`0.22`) and Admin (`0.24`) come from asynchronous list/card content
replacing the loading state vertically; no element moves horizontally
or overlaps, and the screens settle on the layout shown in the
screenshots. The adversarial 188-character unbroken guest token makes
the Main room map very tall (wrapping into many lines) but the page
scrolls normally with zero clipped or off-screen content; realistic
long spaced names wrap in a few lines (see Rooms/Main captures).

## Findings fixed

Before the fixes, the same heavy seed produced these layout breaks at
1200px (VI/EN):

1. **Main — 803 px horizontal overflow (document width 2003 px) in
   both locales.** Long unbroken guest names in the headerless
   two-cell stay tables widened the table and both card columns; the
   app-only five-lane room board and room-map section were unstyled
   full-width stacks (with 50 rooms the Main page was 23,792 px tall).
   Fix: `#shell` long-text wrapping
   (`app/src/App.vue:535`), card/list min-width and wrap rules
   (`:813-825`), a five-lane grid for `desk-board` and a six-column
   shared grid for the `desk-roommap` floor cards with zero-minimum
   items (`:851-881`).
2. **Rooms — 980 px (VI) / 1075 px (EN) horizontal overflow (document
   width 2180/2275 px).** The six-column room-card grid tracks
   expanded to their content's min-content width when a 97-character
   room-type name or 190-character guest name appeared, pushing cards
   off-screen. Fix: zero-minimum grid items and card bodies plus
   wrapping on the type/note lines while preserving the design's
   `repeat(6, 1fr)` grid (`app/src/App.vue:1801-1809`, `:1842-1848`,
   `:1911-1925`).
3. **Folio — 725 px (VI) / 740 px (EN) horizontal overflow (document
   width 1925/1940 px); payments card squeezed unusable.** The long
   folio title expanded the left `1fr` track, collapsing the right
   `1fr` column. Fix: zero-minimum `folio-layout` columns
   (`app/src/App.vue:1234-1236`), wrapping on the line item and
   non-shrinking amount (`:1299-1310`).
4. **Admin — 24 role-action buttons clipped (VI/EN).** Buttons shrunk
   in the flex row (`scrollWidth` 56-60 px vs `clientWidth` 47-48 px)
   next to long display names; the long first-column text had no
   shrink allowance. Fix: first-column flex/min-width/wrap and
   non-shrinking select/button rules (`app/src/App.vue:1514-1530`).
5. **Manage — 5 type-row Edit buttons clipped (`scrollWidth` 60-62 px
   vs `clientWidth` 56-60 px).** Same flex-shrink class. Fix:
   `manage-row-main` flex/min-width/wrap and non-shrinking row action
   (`app/src/App.vue:2391-2399`, `:2486-2494`), plus zero-minimum room
   row cells (`:2411-2418`).
6. **Bookings — 451 px horizontal overflow (document width 1651 px).**
   The unbroken guest token expanded the first grid column and the
   row-open button; the detail card's value cell also had no wrap
   allowance. Fix: zero-minimum grid cells, row-open max-width/wrap,
   and detail `dd` wrapping (`app/src/App.vue:2766-2769`,
   `:2790-2808`, `:2877-2881`).
7. **Print — 542 px (VI) / 579 px (EN) horizontal overflow (document
   width 1742/1779 px).** The in-house stay select expanded to the
   longest guest option label. Fix: bounded full-width Print labels,
   inputs, and selects plus full-width tables (`app/src/App.vue:1411-1425`).

Stay and Book already wrapped long names without overflowing; their
screens are captured in this evidence set for completeness. The
subject/verb layout, design tokens, copy, routes, hooks, API calls,
and product behaviour are unchanged; `docs/design/*` is byte-identical.

## Guard

The regression guard is
[`app/e2e/heavy-data-layout.spec.ts`](../../../../app/e2e/heavy-data-layout.spec.ts):
it signs in through the real gate, intercepts the desk reads with
deterministic heavy fixtures (50 rooms, long names, 50 folio lines,
50 bookings, 25 accounts, 50 audit rows), runs at a 1200px viewport,
and asserts for Main, Rooms, Folio, Admin, Manage, Bookings, and Print:
no document/body horizontal overflow, no element past the viewport, no
clipped card/button/text content (excluding only the recorded shell
brand ellipsis), equal Folio columns, six-column room grids, the
five-lane Main board, and the bounded Print stay select.

## Verification

- `cd app && npm test -- --maxWorkers=2` — 33 files, 616 tests pass.
- `cd app && npm run lint` — 0 errors (196 pre-existing warnings).
- `cd app && npm run build` — `vue-tsc --noEmit && vite build` green.
- `npx playwright test heavy-data-layout` against the heavy lab
  (1200px viewport) — 4/4 pass.
- `npx playwright test design-facts dom-diff` with
  `DESIGN_FACTS_DIR` on a fresh isolated `hotel-lab-1435-gates` lab
  (configured example state, guard-checked) — 59/59 pass (30/30
  design-facts and 29/29 DOM-diff; no guard weakened or allowlist
  widened).
- `git diff --exit-code docs/design` — byte-identical owner design
  files.
- Both isolated labs (`hotel-lab-1435`, `hotel-lab-1435-gates`) were
  torn down with `down -v` after capture (guard-checked); the shared
  `hotel-mgmt` project was untouched.
- The #563 living audit record and its affected images were refreshed
  with the fixed layout on the same 1200px VI/EN capture discipline
  (`docs/testing/evidence/563/README.md` and the #563 audit comment
  change log).

<!-- ao-role: dev -->
Role: dev · AO session hotel-mgmt-1435
