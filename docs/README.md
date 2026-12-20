# Documents

Status: active (index). Single entry point for every document type in
this project: each row points at its real path with status `active` or
`stub (not needed yet)` plus the owning role. A third status,
`draft (owner approval pending)`, marks a document that exists and is
under owner review but is not yet binding; `docs/design/RoomsRates.dc.md`
carried it until the owner approved that board on #590 (2026-11-09) and
it became `active`, and no document is pending owner review today. Every file under `docs/`
is in one of the tables — no orphans, no dead links. All content is
English.

The product scope, the PRD, and the MVP requirements exist (their rows
are marked active below). The stack direction is decided — ADR-0001
(monorepo polyglot) was accepted 2026-10-23 — and the Architecture and
Technical rows below are active outlines. The remaining spec groups
below stay stubs. They flip to `active` through
the normal spec-gated flow (see the `spec-gate` skill) as the owner
scopes further slices. Do not invent hotel product requirements to
fill them early.

Paths are relative to `docs/`, except the two repo-root files in the
Development table, which use a `../` prefix.

## Spec ownership (role -> groups)

| Role | Groups |
|---|---|
| `product-owner` | Business, Product, Project, Support (`sla-support-policy.md` only) |
| `business-analyst` | Requirements |
| `architect` (as solution architect) | Architecture, Technical |
| `dev` | Development (implementer, not a spec role — see the note there) |
| `qa-lead` | Testing |
| `release-manager` | DevOps, Operations, Release |
| `content` | Support (`user-guide.md` and `faq-troubleshooting.md` only) |
| `ai-engineer` | Agentic template (harness docs; implementer, not a spec role — see the note there) |
| `spec-reviewer` | none (read-only gate over all groups) |

## Business

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| BRD | `business/brd.md` | stub (not needed yet) | `product-owner` | business requirements: goals, stakeholders, scope boundaries |
| Business case | `business/business-case.md` | stub (not needed yet) | `product-owner` | investment rationale: costs, benefits, options |
| Market research | `business/market-research.md` | stub (not needed yet) | `product-owner` | market and competitor notes feeding scope decisions |
| KPI success metrics | `business/kpi-success-metrics.md` | stub (not needed yet) | `product-owner` | success metrics and targets for the product |

## Product

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| MVP scope | `product/mvp-scope.md` | active | `product-owner` | MVP scope for the small-hotel PMS (Closes #9) |
| PRD | `product/prd.md` | active | `product-owner` | product requirements document for the small-hotel PMS (Closes #29) |
| Roadmap | `product/roadmap.md` | active | `product-owner` | sequenced direction across milestones (Closes #30) |
| Personas | `product/personas.md` | active | `product-owner` | user archetypes the product serves (Closes #30) |
| User stories | `product/user-stories.md` | active | `product-owner` | stories expressing user needs per slice (Closes #30) |
| Acceptance criteria | `product/acceptance-criteria.md` | active | `product-owner` | done-conditions per slice (Closes #59; section 15 Refs #646, section 16 Refs #647, section 17 Refs #648, section 18 Refs #632, section 19 Refs #631, section 20 Refs #634, section 21 Refs #627, section 22 Refs #630, section 23 Refs #635, section 24 Refs #641, section 25 Refs #640, section 26 Refs #639, section 27 Refs #643, section 28 Refs #642, section 29 Refs #636, section 30 Refs #633, section 31 Refs #637, section 32 Refs #638, section 33 Refs #767, section 34 Refs #773, section 35 Refs #774, section 36 Refs #830, section 37 Refs #831) |
| Phase glossary | `product/phase-glossary.md` | active | `product-owner` | project phase definitions with entry/exit evidence (Closes #226) |
| UX flows and wireframes | `product/ux-flows-wireframes.md` | active | `product-owner` | full-system journey flow maps, screen inventory, wireframes, wording rules, prototype record (Closes #412) |
| Desk UI design rollout | `product/desk-ui-design-rollout.md` | active | `product-owner` | six-screen Claude UI rollout scope, tokens, UI contract, per-screen breakdown (Closes #419; section 6.16 Refs #646, section 6.17 Refs #647, section 6.18 Refs #648, section 6.19 Refs #632, section 6.20 Refs #631, section 6.21 Refs #634, section 6.22 Refs #640, section 6.23 Refs #830) |
| Desk UI pixel-faithful restyle | `product/desk-ui-pixel-faithful-restyle.md` | active | `product-owner` | shell-plus-six-screen owner-design rebuild scope, tokens, rebuild-vs-keep mappings, UI contract, per-surface breakdown (Closes #517; board-parity refresh Refs #830) |
| Desk UI heavy-data layout robustness | `product/desk-ui-heavy-data-robustness.md` | active | `product-owner` | T2 layout robustness rules for every desk screen at 1200px under realistic/heavy data, preserved parity and divergences, UI contract delta, AC-ROB id map (Refs #831) |
| FE design reference | `design/README.md` | active | `product-owner` | owner-supplied authoritative FE designs: six `.dc.html` boards plus `manifest.json` that implementation must follow (Closes #462) |
| Rooms and rates management design | `design/RoomsRates.dc.md` | active | `product-owner` | owner-approved board for the rooms/rates management desk screen: wireframes for room types, rooms and floors, nightly prices, no-price empty state, refusal path, catalogue keys (Refs #590; approved 2026-11-09, D-23) |
| Rooms and rates management | `product/rooms-rates-management.md` | active | `product-owner` | product spec for the rooms and rates management desk screen: scope, screen sections, no-price empty state, refusal path, UI contract, AC-MANAGE id map (Refs #590; numbered h2 headings Refs #830) |
| Booking management view | `product/booking-management-view.md` | active | `product-owner` | product spec for the read-only booking register desk screen: night-range filter, booking rows (guest, reference, room type, assigned room, dates, nights, quoted total, state), `GetReservation` row detail, plain-word states, UI contract, AC-BMV id map (Refs #648) |
| Scope | `product/scope.md` | stub (not needed yet) | `product-owner` | in/out scope statement for the product (`product/mvp-scope.md` is the operative scope statement) |

## Requirements

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| MVP requirements | `requirements/mvp-requirements.md` | active | `business-analyst` | numbered FRs, measurable NFRs, per-hotel workflow customisation, traceability (Closes #10; section 8 Refs #338; section 23 Refs #646; section 24 Refs #647; section 25 Refs #648; section 26 Refs #632; section 27 Refs #631; section 28 Refs #634; section 29 Refs #627; section 30 Refs #630; section 31 Refs #635; section 32 Refs #641; section 33 Refs #640; section 34 Refs #639; section 35 Refs #643; section 36 Refs #642; section 37 Refs #636; section 38 Refs #633; section 39 Refs #637; section 40 Refs #638; section 41 Refs #767; section 42 Refs #773; section 43 Refs #774; section 44 Refs #830; section 45 Refs #831) |
| Domain consistency audit | `requirements/domain-consistency-audit.md` | active | `business-analyst` | cross-doc audit: scope↔PRD↔stories↔FRs/NFRs, gaps, contradictions, deduped questions, terminology (Closes #41) |
| Behaviour sequence diagrams | `requirements/sequence-diagrams.md` | active | `business-analyst` | time-ordered booking, check-in/out, folio and housekeeping flows with FR and FR-CUS mapping (Closes #43; Seq-9 Refs #646; Seq-8 Refs #647; Seq-15 Refs #648; Seq-10/Seq-11 Refs #634) |
| Functional requirements | `requirements/functional-requirements.md` | stub (not needed yet) | `business-analyst` | numbered functional requirements with one guard each |
| Non-functional requirements | `requirements/non-functional-requirements.md` | stub (not needed yet) | `business-analyst` | measurable NFRs (performance, reliability, usability) |
| SRD | `requirements/srd.md` | stub (not needed yet) | `business-analyst` | stakeholder requirements definition |
| SRS | `requirements/srs.md` | stub (not needed yet) | `business-analyst` | software requirements specification |
| Business rules | `requirements/business-rules.md` | active | `business-analyst` | domain policies constraining behaviour (Closes #58; BR-50/BR-51 Refs #634; BR-52 Refs #632; BR-59 Refs #627; BR-60 Refs #630; BR-61 Refs #635; BR-62 Refs #641; BR-63 Refs #640; BR-64 Refs #639; BR-65 Refs #643; BR-66 Refs #642; BR-67 Refs #636; BR-68 Refs #633; BR-69 Refs #637; BR-70 Refs #638; BR-71 Refs #767; BR-72 Refs #773; BR-73 Refs #774) |
| Use cases | `requirements/use-cases.md` | active | `business-analyst` | actor-goal flows through the system (Closes #58; UC-8 Refs #646; UC-6/UC-7 Refs #647; UC-13 Refs #648) |
| Data dictionary | `requirements/data-dictionary.md` | active | `business-analyst` | shared definitions of data entities and fields (Closes #58; sections 1-2 Refs #646; sections 2/8 Refs #647; section 1 Refs #648; section 16 Refs #630; sections 8-9 Refs #637; sections 8-9 Refs #774) |
| Integration contract needs | `requirements/integration-contract-needs.md` | active | `business-analyst` | requirements-side input to module contracts: operations, payloads, sync/async, errors, config (Closes #96; section 3b Refs #634; section 9 Refs #627; sections 8/9 Refs #630) |

## Architecture

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| HLD | `architecture/hld.md` | active | `architect` | high-level design: subsystems and their responsibilities (Closes #11; section 15 Refs #601; section 16 Refs #646; section 17 Refs #647; section 18 Refs #632; section 19 Refs #631; section 20 Refs #634; section 21 Refs #630; section 22 Refs #635; section 23 Refs #641; section 24 Refs #640; section 25 Refs #639; section 26 Refs #643; section 27 Refs #642; section 28 Refs #636; section 29 Refs #633; section 30 Refs #637; section 31 Refs #638; section 32 Refs #767; section 33 Refs #773; section 34 Refs #830; section 35 Refs #831) |
| LLD | `architecture/lld.md` | active | `architect` | low-level design: modules, interfaces, data flow (Closes #97; section 21 Refs #601; section 22 Refs #646; section 23 Refs #647; section 24 Refs #648; section 25 Refs #632; section 26 Refs #631; section 27 Refs #634; section 28 Refs #627; section 29 Refs #630; section 30 Refs #635; section 31 Refs #641; section 32 Refs #640; section 33 Refs #639; section 34 Refs #643; section 35 Refs #642; section 36 Refs #636; section 37 Refs #633; section 38 Refs #637; section 39 Refs #638; section 40 Refs #767; section 41 Refs #773; section 42 Refs #774; section 43 Refs #830; section 44 Refs #831) |
| System architecture | `architecture/system-architecture.md` | active | `architect` | overall system structure and deployment view (Closes #11) |
| ERD | `architecture/erd.md` | active | `architect` | entity-relationship model of the domain data (Closes #11) |
| Sequence diagrams | `requirements/sequence-diagrams.md` (see Requirements) | stub (not needed yet) | `architect` | behaviour depiction lives with requirements per #43; no separate architecture diagram |
| State machine | `architecture/state-machine.md` | active | `architect` | lifecycle states and transitions of core entities (Closes #11; section 1.1 Refs #646; section 2.1 Refs #647, #773) |
| ADR template | `architecture/decisions/adr-0001-template.md` | stub (not needed yet) | `architect` | decision-record template (the decisions directory holds ADRs) |
| ADR-0001 monorepo polyglot | `architecture/decisions/adr-0001-monorepo-polyglot.md` | active | `architect` | accepted monorepo with polyglot modules (Closes #11; accepted 2026-10-23, Closes #85) |
| ADR-0002 cross-stack layering | `architecture/decisions/adr-0002-cross-stack-layering.md` | active | `architect` | stack-idiomatic layering differences are intentional (Closes #181; accepted 2026-10-24, Closes #188) |
| ADR-0003 desk UI framework | `architecture/decisions/adr-0003-desk-ui-vue-vite.md` | active | `architect` | desk UI migrates to Vue 3 + Vite CSR static build served by Nginx (Refs #285; accepted 2026-10-25; desk-surface visuals partially superseded by owner decision B, Refs #517) |
| ADR-0004 REST versioning, auth, errors | `architecture/decisions/adr-0004-rest-versioning-auth-errors.md` | active | `architect` | versioned REST cross-cutting design: URL+contract versioning, session auth, problem+json error envelope (Closes #414; proposed) |
| ADR-0005 server-side check-out gate | `architecture/decisions/adr-0005-server-side-checkout-gate.md` | active | `architect` | Stay re-derives the check-out balance and approval provenance from Billing; client claims advisory; fail-closed (Refs #601; proposed) |
| ADR-0006 server-side availability derivation | `architecture/decisions/adr-0006-server-side-availability-derivation.md` | active | `architect` | the overbooking ceiling comes from the recorded room inventory (Rooms), not the request's `sellableUnits`; advisory field, fail-closed capacity read (Refs #631; accepted 2026-11-24) |
| ADR-0007 reservation price authority | `architecture/decisions/adr-0007-server-side-reservation-price-authority.md` | active | `architect` | Reservations re-derives the frozen price basis from a Pricing `QuotePrice` read; client total advisory and compared; disagreement refused `PRICE_CHANGED`, unreadable Pricing fail-closed (Refs #632; accepted 2026-11-24, issuecomment-7128035918) |
| ADR-0008 folio write verification | `architecture/decisions/adr-0008-folio-write-stay-verification.md` | active | `architect` | Billing verifies the stay through `GetStayRef` before every folio write and before creating a folio on a read; unknown/closed/unreadable refusals; fail-closed (Refs #634; accepted 2026-11-26) |
| REST resource surface | `architecture/rest-resource-surface.md` | active | `architect` | per-module REST surface: resource naming, methods, statuses, shape refs, Idempotency-Key rule (Closes #415; proposed) |
| REST migration rollout | `architecture/rest-migration-rollout.md` | active | `architect` | migration path and rollout plan: strangler phases, gates, rollback, compat matrix, decommission (Closes #416; proposed) |
| Candidate architectures | `architecture/candidate-architectures.md` | active | `architect` | candidate structures, customisation, strategies, trade-offs, recommendation (Closes #67) |
| Contract readiness | `architecture/contract-readiness.md` | active | `architect` | walking-skeleton contract/file checklist with traces, stub boundary, CI gate, open questions (Closes #108) |
| C4 containers | `architecture/c4-containers.md` | active | `architect` | container + component diagrams with per-edge sources (Closes #193) |
| Event flow | `architecture/event-flow.md` | active | `architect` | outbox-to-reporting data flow with flagged gaps (Closes #193; live syncer Refs #825) |

### Service design (as-built, per service)

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| Reservations design | `architecture/services/reservations.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 8 planned delta Refs #646; section 9 planned delta Refs #632; section 10 planned delta Refs #631; section 7 bounds Refs #630; section 11 planned delta Refs #643) |
| Stay design | `architecture/services/stay.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 8 planned delta Refs #601; section 9 planned delta Refs #646; section 10 Refs #647; section 7 bounds Refs #630; section 11 planned delta Refs #643) |
| Rooms design | `architecture/services/rooms.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 8 Refs #647; section 9 planned delta Refs #631; section 7 bounds Refs #630; section 10 planned delta Refs #643; sections 3/4 sellability Refs #636; section 11 capacity write rule Refs #637; section 12 release-target refusal Refs #773; section 13 features write rule Refs #774) |
| Rates design | `architecture/services/rates.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 7 bounds Refs #630; sections 3-4 fail-closed input Refs #633; sections 4/6 plan-write failure Refs #767) |
| Guests design | `architecture/services/guests.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 7 bounds Refs #630; sections 4/6/8 identity ambiguity and payload bounds Refs #640; section 9 planned delta Refs #643) |
| Billing design | `architecture/services/billing.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 8 planned delta Refs #601; section 9 planned delta Refs #634; section 7 bounds Refs #630; section 10 planned delta Refs #635; section 11 planned delta Refs #643) |
| Reporting design | `architecture/services/reporting.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 7 bounds Refs #630; sections 4/6/8 range-cap refusal Refs #641; sections 3/4/9 build-aside and swap Refs #642; section 10 live outbox wiring Refs #825) |
| Admin design | `architecture/services/admin.md` | active | `architect` | as-built pattern/layers, verified flowcharts, deps, error mapping, operations (Closes #181; section 7 bounds Refs #630; sections 2/4/6 auth-before-parse and config shape refusal Refs #639; section 8 planned delta Refs #643; section 7 boot secrets Refs #638) |

## Technical

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| API spec | `technical/api-spec.md` | active | `architect` | contracts for service interfaces and endpoints (outline, Closes #11; provider-derived booking price input Refs #632; section 1 money ceiling Refs #635; section 1 date-window span Refs #641; section 1 guest payload bounds Refs #640; section 1 Admin ordering and config shapes Refs #639; section 1 audit actor Refs #643; section 2 capacity write rule Refs #637; section 2 Admin boot precondition Refs #638; section 2 release-target pair Refs #773; section 2 features write rule Refs #774) |
| Schema | `technical/schema.md` | active | `architect` | data schemas and validation rules (Closes #97; section 5 write-time guest bounds Refs #640; section 0 audit actor Refs #643; section 3 features write rule Refs #774) |
| Desk UI fact schema | `technical/desk-ui-fact-schema.md` | active | `architect` | DOM-vs-design UI fact schema contract for the six desk screens: fields, record shape, provenance convention, determinism and zero-binary requirements (Closes #465); app-only nav tab allowances for the eighth and ninth desk tabs (Refs #590; bookings Refs #648); layout-robustness boundary note for the #831 heavy-data robustness contract (Refs #831) |
| Integration | `technical/integration.md` | active | `architect` | third-party and cross-system integration contracts (Closes #97; C1 Refs #632; C2 Refs #631; C7 Refs #601; C4 Refs #646; C8 Refs #634; section 10 Refs #630; section 0 audit actor Refs #643) |
| Error handling | `technical/error-handling.md` | active | `architect` | error taxonomy and handling conventions (outline, Closes #11; section 1 Refs #627; section 1.1 Refs #630; section 1.2 Refs #635; section 1.3 Refs #641; section 1.4 Refs #640; section 1.5 Refs #639; section 6 Refs #632; section 2 Refs #631; section 4 Refs #647; section 5 Refs #634; section 1.6 Refs #643; section 1.7 Refs #633) |
| Security threat model | `technical/security-threat-model.md` | active | `architect` | threats, mitigations, and trust boundaries (Closes #97; B5 + R5–R7 Refs #601; B6 + R-OVB-1/R-OVB-6 Refs #631; R5 narrowed + R8 Refs #634; R9–R11 Refs #632; section 6 audit actor Refs #643; sections 4/5/8 boot key provenance and R12 Refs #638) |

## Development

Note: `dev` is the implementer, not a spec role — it builds from
approved specs and owns no spec group. The rows below are working
docs and plans, not gated specs.

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| Repository README | `../README.md` | active | `dev` | repo-root entry point: what this repo is and where to start |
| Contributing guide | `../CONTRIBUTING.md` | stub (not needed yet) | `dev` | repo-root contribution workflow |
| Setup | `development/setup.md` | stub (not needed yet) | `dev` | local environment setup steps |
| Coding standards | `development/coding-standards.md` | stub (not needed yet) | `dev` | code style and review conventions |
| Implementation plan | `development/implementation-plan.md` | stub (not needed yet) | `dev` | build sequencing per approved scope |
| Task breakdown | `development/task-breakdown.md` | stub (not needed yet) | `dev` | work items derived from the plan |
| Desk-loop API spec | `../contracts/openapi.yaml` | active | `dev` | curated desk-loop OpenAPI source of truth, 14 ops (Closes #228) |
| Desk-loop API docs | `../frontend/docs/index.html` | active | `dev` | Swagger UI served at `/docs` on a local stack (Closes #228) |

## Testing

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| Test strategy | `testing/test-strategy.md` | active | `qa-lead` | testing approach, levels, and entry/exit criteria (Closes #62) |
| Traceability matrix | `testing/traceability-matrix.md` | active | `qa-lead` | FR/NFR-to-guard map (every item keeps at least one guard) (Closes #62; section 11 Refs #590, section 12 Refs #600, section 13 Refs #601, section 14 Refs #646, section 15 Refs #647, section 16 Refs #648, section 17 Refs #632, section 18 Refs #631, section 20 Refs #634, section 21 Refs #627, section 22 Refs #630, section 23 Refs #635, section 24 Refs #641, section 25 Refs #640, section 26 Refs #639, section 27 Refs #643, section 28 Refs #642, section 29 Refs #636, section 30 Refs #633, section 31 Refs #637, section 32 Refs #638, section 33 Refs #767, section 34 Refs #773, section 35 Refs #774, section 36 Refs #830, section 37 Refs #831) |
| Test report | `testing/test-report.md` | active | `qa-lead` | consolidated full-MVP results with pass evidence per cell (Closes #214) |
| Phase 6 QA plan | `testing/phase-6-qa-plan.md` | active | `qa-lead` | scoped independent-QA pass plan: entry, activities, bug flow, exit (Closes #264) |
| A1 desk-loop run log | `testing/phase-6-qa-a1-run-log.md` | active | `qa-lead` | scripted live-stack desk-loop record: per-step observed-vs-expected, screen surfaces, admin reads, evidence, defects (Closes #267) |
| A1-lite Vue desk-loop run log | `testing/phase-6-qa-a1-lite-run-log.md` | active | `qa-lead` | post-migration desk-loop record through the Vue SPA: same seed discipline as A1, `/app/*` surfaces + legacy redirects, admin reads, evidence, clean bill (Closes #316) |
| A2 PERF bounds run log | `testing/phase-6-qa-a2-run-log.md` | active | `qa-lead` | PERF bounds run record: hardware decision, variant numbers with environment labels, CI job/run ids, regression comparison, defects (Closes #268) |
| A3 exploratory run log | `testing/phase-6-qa-a3-run-log.md` | active | `qa-lead` | exploratory pass per FE screen: time-boxed front-desk sessions per screen + scenario with outcomes, defects filed (Closes #269) |
| A3 Vue exploratory run log | `testing/phase-6-qa-a3-vue-run-log.md` | active | `qa-lead` | exploratory pass per Vue SPA screen: time-boxed live sessions per screen + scenario with outcomes, defects filed (Closes #317) |
| A4 full-CI regression run log | `testing/phase-6-qa-a4-run-log.md` | active | `qa-lead` | full CI regression record on the QA build: build SHA, CI run/job ids, per-stack verdicts, all-green (Closes #270) |
| Browser E2E plan | `testing/browser-e2e-plan.md` | active | `qa-lead` | Playwright browser-E2E spec for the Vue desk flows: flows, browsers, CI placement, install/caching, pass criteria incl. MIME smoke (Closes #334) |
| Desk styling test traceability | `testing/desk-styling-test-traceability.md` | active | `qa-lead` | parity + missing-guard traceability for the #338 desk styling pass: existing guards by `file:line`, TBD guards M1–M7, stand-in demo run record spec (Refs #338) |
| Desk UI rollout test traceability | `testing/desk-ui-rollout-test-traceability.md` | active | `qa-lead` | parity + new-guard traceability for the #419 six-screen rollout: AC-DSK-1..19 to guards, D1–D19 created by the screen PRs and the later slices (Refs #419; #438, #565, #568, #581, #600; #830 board-parity supersession note Refs #830) |
| Manual QA testsuite (6-screen desk UI) | `testing/manual-qa-testsuite.md` | active | `qa-lead` | Vietnamese-first manual QA cases per screen plus end-to-end journey, each with preconditions, steps, expected results, and AC-DSK trace (Closes #448); validation + edge-case matrix QA-EDGE-1..14 with scriptable/human-only split (Refs #450; QA-EDGE-8 rewritten and QA-EDGE-13 added for the #588 check-out release and unpaid-close gate; QA-EDGE-14 added for the #600 room-charge posting) |
| DOM diff dynamic-data allowlist | `testing/dom-diff-allowlist.md` | active | `qa-lead` | owner-approved dynamic-data exemptions for the DOM diff gate: what is exempt, why, and how the gate references it (Closes #482; #830 board-parity notes and re-point obligations Refs #830; #831 heavy-data no-widening note Refs #831) |
| Desk restyle test traceability | `testing/desk-restyle-test-traceability.md` | active | `qa-lead` | parity + new-guard traceability for the #517 pixel-faithful restyle: AC-RST-1..8 and FR/NFR-RST to guards, R1–R9 created by the screen PRs, with the #648 narrow-width nav-band clause on R1/AC-RST-1 (D-29) (Refs #517, Refs #648; #830 board-parity supersession note Refs #830) |
| V2 evidence re-baseline plan | `testing/v2-evidence-rebaseline-plan.md` | active | `qa-lead` | side-by-side re-baseline cases, stale-disposition table, and traceability for the v2 boards (Closes #550) |
| Rooms and rates management test traceability | `testing/rooms-rates-management-test-traceability.md` | active | `qa-lead` | cases, guard registry `M1`–`M10` mapped by `file:line` at the merged head, per-section evidence rule `MR-1`, and the `AC-MANAGE-1..11` / `FR-MGMT-1..12` map for the #590 management screen (Refs #590, #609; #830 numbered h2 pointer Refs #830) |
| Check-out settlement test traceability | `testing/checkout-settlement-test-traceability.md` | active | `qa-lead` | cases `CKS-1..CKS-11`, guard registry `S1`–`S12`, evidence rule `SR-1`, and the `AC-CKO-1/2` / `FR-CKS-1..5` map for the server-side check-out settlement gate, with the #588 desk pins that must stay green (Refs #601) |
| Departure release test traceability | `testing/departure-release-test-traceability.md` | active | `qa-lead` | cases `DEP-1..DEP-9`, guard registry `DR1`–`DR13`, evidence rule `DR-E1`, and the `AC-DEP-1..5` / `FR-DEP-1..5` map for the departure release and same-day reuse after check-out, with the #588/#600/#601 pins that must stay green and the lifecycle `D5`/`D6` rows (Refs #646) |
| Arrival reassignment test traceability | `testing/arrival-reassign-test-traceability.md` | active | `qa-lead` | cases `REA-1..REA-9`, guard registry `RR1`–`RR13`, evidence rule `RR-E1`, and the `AC-REA-1..5` / `FR-REA-1..5` map for the arrival room reassignment and vacated-room release, with the definitive-versus-unreadable ordering, the `AC-REA-1` / `FR-REA-1` disposition, and the #586/#588/#596/#600/#601/#614/#646 pins that must stay green (Refs #647) |
| Booking management view test traceability | `testing/booking-management-view-test-traceability.md` | active | `qa-lead` | cases `BMV-1..BMV-9`, guard registry `BM1`–`BM16`, evidence rule `BM-E1`, and the `AC-BMV-1..7` / `FR-BMV-1..7` map for the read-only booking register desk screen, with the inclusive-night boundary pair, the read-count and cap bounds, the `—`-versus-`cell_unreadable` split, the R18 partial-column copy gap, the narrow-width nav-band pin (`BM16`, D-29), and the shell/board pins that must stay green (Refs #648) |
| Price authority test traceability | `testing/price-authority-test-traceability.md` | active | `qa-lead` | cases `PA-1..PA-8`, guard registry `PA1`–`PA14`, evidence rule `PA-E1`, and the `AC-PRC-1..5` / `AC-DSK-20` / `FR-PRC-1..5` map for the server-side reservation price basis, with the forged low/high, matching, legitimate-zero, unreadable, and definitive cases, the two rewired service pins, and the #588/#600/#601/#646/#647 pins that must stay green, plus the `PRICE_CHANGED` 409 / `UPSTREAM_UNAVAILABLE` 503 contract delta (Refs #632) |
| Reservation availability derivation test traceability | `testing/availability-derivation-test-traceability.md` | active | `qa-lead` | cases `AVD-1..AVD-10`, guard registry `O1`–`O13`, evidence rule `OR-1`, and the `AC-OVB-1..3` / `FR-OVB-1..4` / `BR-47..49` map for the server-side reservation availability derivation, with the desk Book pins that must stay green (Refs #631) |
| Folio write verification test traceability | `testing/folio-write-verification-test-traceability.md` | active | `qa-lead` | cases `FWV-1..FWV-10`, guard registry `FW1`–`FW13`, evidence rule `FW-E1`, and the `AC-FWV-1..7` / `FR-FWV-1..5` map for the folio write verification change, with the folio-creating-versus-existing-folio read split, the unknown-stay / closed-stay / unreadable-Stay caller split, the 2-second bounded read, and the #588/#600/#601/#646/#647/#648 pins that must stay green (Refs #634) |
| Internal-error envelope test traceability | `testing/internal-error-envelope-test-traceability.md` | active | `qa-lead` | cases `ERR-1..ERR-8`, guard registry `ERR1`–`ERR9`, evidence rule `ERR-E1`, and the `AC-ERR-1..5` / `FR-ERR-1..3` / `BR-59` map for the backend-fault vocabulary change, with one unexpected-exception guard per Node service, the four-map contract conformance (Stay, Guests, Rooms, Admin), the no-drift pair, and the #588/#600/#601/#646/#647/#648 pins that must stay green (Refs #627) |
| Request-body bounds test traceability | `testing/body-bounds-test-traceability.md` | active | `qa-lead` | cases `BND-1..BND-7`, guard registry `BND1`–`BND28`, evidence rule `BND-E1`, and the `AC-BND-1..5` / `NFR-BND-1..3` / `BR-60` map for the bounded request bodies and finite server timeouts change, with one over-limit refusal guard, one timeout-value guard, and one catalogue guard per backend service across all eight (Stay, Guests, Rooms, Admin, Reservations, Rates, Reporting, Billing), the 65 536/65 537 boundary pair, the no-configuration gate, and the #588/#600/#601/#646/#647/#648 pins that must stay green (Refs #630) |
| Money amount bounds test traceability | `testing/money-amount-bounds-test-traceability.md` | active | `qa-lead` | cases `AMT-1..AMT-8`, guard registry `AMT1`–`AMT20`, evidence rule `AMT-E1`, and the `AC-AMT-1..5` / `NFR-AMT-1..4` / `BR-61` map for the whole-number rule and the one 1 000 000 000 000-minor-unit ceiling on Billing's money adapters, with one fractional guard, one present non-number guard, one over-ceiling guard, and its boundary pair per money field, the `12.0`-is-whole case, the percent split (fractional accepted, 0-100 still the service's), the catalogue pin for both sentences, the no-configuration gate, and the #588/#600/#601/#646/#647/#648 pins that must stay green (Refs #635) |
| Report range cap test traceability | `testing/report-range-cap-test-traceability.md` | active | `qa-lead` | cases `RPT-1..RPT-8`, guard registry `RPT1`–`RPT14`, evidence rule `RPT-E1`, and the `AC-RPT-5..7` / `NFR-RPT-1` / `BR-62` map for the 730-night span cap on `OccupancyReport` and `RevenueSummary`, with the at-cap/one-night-past boundary pair, the huge-window refusal, the before-the-lock placement proof, `details.field` `dateTo`, the catalogue `{max}` sentence, the consistent Rates bound, the no-configuration gate, and the `DailySheet`/`HousekeepingReport` no-change pins (Refs #641) |
| Guest identity ambiguity test traceability | `testing/guest-identity-test-traceability.md` | active | `qa-lead` | cases `GID-1..GID-8`, guard registry `GID1`–`GID14`, evidence rule `GID-E1`, and the `AC-GID-1..7` / `FR-GID-1..3` / `BR-63` map for the ambiguous-name refusal and the guest payload bounds, with the two-guest counted lookup in both stores, the shape and key/value rules, the `notes` 2 000/2 001 boundary pair, the calendar-invalid date pair with the leap-day control, the unbounded-reads and no-migration pins, the `desk.book.guest_ambiguous` state in both locales, the no-configuration gate, and the #588/#600/#601/#627/#630/#631/#634/#635/#641/#646/#647/#648 pins that must stay green (Refs #640) |
| Admin authenticate-before-parse and config-shape test traceability | `testing/admin-auth-config-test-traceability.md` | active | `qa-lead` | cases `CFG-1..CFG-10`, guard registry `CFG1`–`CFG24`, evidence rule `CFG-E1`, and the `AC-CFG-1..5` / `FR-CFG-1..3` / `BR-64` map for the Admin session-before-body order and the per-key config shape table, with the four unauthenticated malformed/oversized 401 cases, the no-store-call evidence, the 401-then-400-then-403 ordering pair (`SignIn` exempt), the eleven per-key rule sets, the whole-write and no-`config.updated` proof, the accepted boundaries, the outside-table keys, Postgres parity, the five new sentences in both locales, the bearer-helper parity table, the no-configuration/no-migration gate, and the #588/#600/#601/#627/#630/#631/#634/#635/#640/#641/#646/#647/#648 pins that must stay green (Refs #639) |
| Audit actor provenance test traceability | `testing/audit-actor-test-traceability.md` | active | `qa-lead` | cases `SEC-1..SEC-10`, guard registry `SEC1`–`SEC36`, evidence rule `SEC-E1`, and the `AC-SEC-1..5` / `FR-SEC-1..4` / `BR-65` map for the session-derived audit actor, with one spoofed-actor guard per audited write operation per stack (Stay 4, Guests 1, Rooms 7, Reservations 6, Billing 9, Admin config 1), the additive `requestActor` annotation key-set matrix, the column-only drop rule, the existing-refusal placement, the six per-service no-session 401 cases (Stay and Guests new), the forwarded-completion agreement, the Admin boot seed, the shape/contract gate, the no-configuration/no-migration gate, and the #588/#600/#601/#627/#630/#631/#634/#635/#640/#641/#646/#647/#648/#639 pins that must stay green (Refs #643) |
| Failed rebuild consistency test traceability | `testing/failed-rebuild-consistency-test-traceability.md` | active | `qa-lead` | cases `RB-1..RB-6`, guard registry `RB1`–`RB12`, evidence rule `RB-E1`, and the `AC-RPT-8..10` / `FR-RPT-5..7` / `BR-66` map for the all-or-nothing Reporting rebuild publication, with the build-aside/swap-on-success case, the aborted-rebuild-keeps-the-published-set proof (rows, offsets, seen record, and last-good `asOf`), the never-rebuilt empty state, the one-complete-set concurrent read under `-race`, the byte-identical success comparator against the live-ingest path, the never-through-a-read rule, the fixed-code and one-store/no-migration gates, and the #588/#600/#601/#627/#630/#631/#634/#635/#639/#640/#641/#643/#646/#647/#648 pins that must stay green (Refs #642) |
| Room state sellability test traceability | `testing/room-state-sellability-test-traceability.md` | active | `qa-lead` | cases `RSS-1..RSS-10`, guard registry `SL1`–`SL12`, evidence rule `SL-E1`, and the `AC-SEL-1..4` / `FR-SEL-1..4` / `BR-67` map for the room-state sellability change, with the explicit two-name non-sellable set plus the vacant-state positive control, the subtract-once rule, the single-room 200 with `sellableCount: 0`, the `STATE_ILLEGAL` block priority, the both-stores parity (Postgres half skipped without `TEST_PG_URL`), the unchanged #631 ceiling, the desk sold-out refusal re-run, and the #588/#600/#601/#631/#632/#634/#639/#640/#641/#642/#643/#646/#647/#648 pins that must stay green (Refs #636) |
| Rates fail-closed input test traceability | `testing/rates-input-refusal-test-traceability.md` | active | `qa-lead` | cases `RTE-1..RTE-10`, guard registry `RTE1`–`RTE14`, evidence rule `RTE-E1`, and the `AC-RTE-6..10` / `FR-RTE-6..10` / `BR-68` map for the fail-closed Rates restriction and availability inputs, with the four non-boolean `closedToArrival` refusals and their stored-effect proof, the malformed and unpriced `roomTypeId` pair (`defaultUnits` is not a price), the advisory `totalUnits` in both directions, the sum and percent overflow refusals with no partial total, the 64/2 000 code-point plan bounds with the non-string pair, the both-stores parity (Postgres half skipped without `TEST_PG_URL`), the four fixture re-seeds, and the #588/#600/#601/#627/#630/#631/#632/#634/#635/#636/#639/#640/#641/#642/#643/#646/#647/#648 pins that must stay green (Refs #633) |
| Room capacity validation test traceability | `testing/capacity-validation-test-traceability.md` | active | `qa-lead` | cases `CAP-1..CAP-8`, guard registry `CAP1`–`CAP10`, residual-risk record `CAP-R1`, evidence rule `CAP-E1`, and the `AC-CAP-1..4` / `FR-CAP-1..4` / `BR-69` map for the whole-number-of-at-least-1 room and room-type capacity rule, with the accepted `1`/`21`/`2.0` boundaries and no upper bound, every refusal class (negative, zero, fractional, `1e999`/`Infinity`/`NaN`, non-number) on both operations and both stores, the nothing-written / no-`room-upserted` proof, the one-shared-check parity, the onboarding wizard floor in both locales, the catalogue and contract gates, the Postgres `INT` ceiling as an unguarded residual risk, and the #588/#600/#601/#627/#630/#631/#632/#633/#634/#635/#636/#639/#640/#641/#642/#643/#646/#647/#648 pins that must stay green (Refs #637) |
| Admin fail-closed boot test traceability | `testing/admin-fail-closed-boot-test-traceability.md` | active | `qa-lead` | cases `BOOT-1..BOOT-8`, guard registry `BOOT1`–`BOOT5`, residual-risk record `BOOT-R1`, evidence rule `BOOT-E1`, and the `AC-BOOT-1..5` / `FR-BOOT-1..5` / `BR-70` map for the Admin fail-closed secret boot, with the two fail-closed boots (empty as well as unset), the five-value denylist on both secrets, the `ADMIN_DEV_MODE=1` switch and its non-enabling values, the `NODE_ENV`-inert pair, the no-value-in-output rule, the no-store/no-migration/no-owner absence proofs, the denylist parity with `script/preflight.sh`, the no-environment suite path, the bundle and pre-flight gate, the no-configuration/no-migration and no-catalogue gates, and the #588/#600/#601/#627/#630/#639/#643 pins that must stay green (Refs #638) |
| Failed rate-plan write test traceability | `testing/plan-upsert-failure-test-traceability.md` | active | `qa-lead` | cases `PLN-C1..PLN-C8`, guard registry `PLN-1`–`PLN-9`, residual-risk record `PLN-R1`, evidence rule `PLN-E1`, and the `AC-PLN-1..4` / `FR-PLN-1..5` / `BR-71` map for the Rates plan-upsert driver failure, with the hermetic closed-pool and stubbed-driver refusal, the nothing-stored / no-`rate-plan-changed` proof and the no-phantom-plan reads, the 500 handler envelope that is never a `200` with an empty `id`, the retry-after-recovery write, the byte-identical healthy create/update, the unchanged in-memory store and desk create paths, the contract and no-configuration/no-migration gates, and the #588/#600/#601/#627/#630/#631/#632/#633/#634/#635/#636/#637/#639/#640/#641/#642/#643/#646/#647/#648 pins that must stay green (Refs #767) |
| Release target test traceability | `testing/release-target-test-traceability.md` | active | `qa-lead` | cases `REL-C1..REL-C8`, guard registry `REL-1`–`REL-14`, residual-risk record `REL-R1`, evidence rule `REL-E1`, and the `AC-REL-1..5` / `FR-REL-1..5` / `BR-72` map for the `ReleaseRoom` release-target rule, with the two accepted targets and the preserved absent default in both stores, the `vacant-clean`/`out-of-order`/non-string/`null` refusals answering `VALIDATION_FAILED` (never `STATE_ILLEGAL`), the nothing-written proof (no state change, no `room_status_history` row, no `room.state-changed` event), the room-answer precedence and store parity, the #647 compensating-release boundary against `ALLOWED_TRANSITIONS`, the unchanged desk and e2e callers, the contract and catalogue gates, the no-configuration/no-migration gate, and the #588/#600/#601/#627/#630/#631/#632/#633/#634/#635/#636/#637/#639/#640/#641/#642/#643/#646/#647/#648/#767 pins that must stay green (Refs #773) |
| Room and room-type features bound test traceability | `testing/features-bounds-test-traceability.md` | active | `qa-lead` | cases `FEA-1..FEA-8`, guard registry `G-FEA-1`–`G-FEA-12`, residual-risk record `FEA-R1`, evidence rule `FEA-E1`, and the `AC-FEA-1..3` / `FR-FEA-1..4` / `BR-73` map for the room and room-type `features` object bound, with the accepted 16-key/64-code-unit-key/256-code-unit-value/finite-number/boolean shape and preserved absent create-`{}`/update-keeps meaning, every refusal class (`null`, array, primitive, 17 keys, empty or 65-code-unit key, 257-code-unit value, nested object, array entry, `null` entry, `1e999`/`Infinity`/`NaN`) answering `VALIDATION_FAILED` (never a 5xx) naming `features`, the nothing-written / no-`room-upserted` proof, the one-shared-check parity and no-read-time-revalidation proof, the unchanged legacy stored objects, the EN/VI catalogue sentence, the contract and no-configuration/no-migration gates, the guest-helper and desk no-change gates, and the #588/#600/#601/#627/#630/#631/#632/#633/#634/#635/#636/#637/#639/#640/#641/#642/#643/#646/#647/#648/#767/#773 pins that must stay green (Refs #774) |
| Desk UI 100% board parity test traceability | `testing/desk-ui-parity-test-traceability.md` | active | `qa-lead` | cases `PAR-C1..PAR-C10`, guard registry `G-PAR-1`–`G-PAR-10`, residual-risk note `PAR-R1`, evidence rule `PAR-E1`, and the `AC-PAR-1..10` / `FR-PAR-1..10` map for 100% desk UI board parity of the eight closed #563 gaps across Manage, Main, Onboarding, Rooms, Stay, and Admin, with existing design-facts/DOM-diff/shell-restyle/Manage/Desk/Stay browser pins, pending `G-PAR-*` guard obligations, catalogue parity, preserved decisions/extras, and the #563 living-record/evidence refresh (Refs #830) |
| Desk UI heavy-data layout robustness test traceability | `testing/desk-ui-heavy-data-robustness-test-traceability.md` | active | `qa-lead` | cases `ROB-C1..ROB-C12`, guard registry `G-ROB-1`–`G-ROB-7`, residual-risk note `ROB-R1`, evidence rule `ROB-E1`, and the `AC-ROB-1..6` / `FR-ROB-1..6` / `NFR-ROB-1` map for 1200px heavy-data desk layout robustness across all ten surfaces plus Print, with existing restyle/design-facts/DOM-diff/print pins, pending guard obligations (all-surface guard, overlap measurement, scroll/CLS/long-task targets), `docs/testing/evidence/831/` evidence record, and the #563 living-record refresh (Refs #831) |

## DevOps / Operations / Release

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| CI/CD | `devops/ci-cd.md` | active | `release-manager` | pipeline stages, checks, and merge gates (Closes #133; section 4 adds the Admin boot secrets the CI e2e jobs carry and the no-secret Admin suite path, Refs #638) |
| Deployment | `devops/deployment.md` | active | `release-manager` | deployment targets and procedures (Closes #63; bundle-level service addresses and the stay-to-reservations pre-flight, Refs #646; the upgrade-time stranded-room clearance, Refs #647; the capacity-read pre-flight, Refs #631; the reservations-to-rates booking read, its pre-flight and health check, and the upgrade note on totals frozen before the bundle, Refs #632; the billing-to-stay folio-write address, fail-closed pre-flight, and health check, Refs #634; the third per-sale Admin secret, the fail-closed Admin boot contract per environment, the upgrade note on provisioning the secrets before the bundle, and the fail-open rollback warning, Refs #638) |
| Local dev setup | `devops/local-dev-setup.md` | active | `release-manager` | dev-lab setup + admin secret management (Closes #283; the third per-sale secret `ADMIN_TOKEN_KEY` and the `ADMIN_DEV_MODE=1` dev path, Refs #638) |
| Environment | `devops/environment.md` | stub (not needed yet) | `release-manager` | environment inventory and configuration |
| Runbook | `operations/runbook.md` | active | `release-manager` | step-by-step operating procedures, fresh at merge time (Closes #63; section 8 adds the same-day room turnover and the stuck departed booking, Refs #646; section 9 adds the room stranded with no guest in it, Refs #647; section 11 adds the availability-read fault, Refs #631; section 14 adds the folio write refused because the stay could not be checked, Refs #634; section 15 adds the price-changed and unreadable-pricing booking refusals and the pre-bundle total note, Refs #632; section 16 adds the Admin-refuses-to-boot symptom where nobody can sign in, its two causes, and the support note, Refs #638) |
| Monitoring and alerting | `operations/monitoring-alerting.md` | stub (not needed yet) | `release-manager` | signals, dashboards, and alert routing — stub stays until the first exporter lands (ADR-0001 Prometheus + Grafana) |
| Backup and DR | `operations/backup-dr.md` | active | `release-manager` | backup, restore, and disaster-recovery plan (Closes #63) |
| Pilot exit checklist | `operations/pilot-exit-checklist.md` | active | `release-manager` | per-sale runbook walkthrough record and pilot exit checklist (Closes #153) |
| POC demo checklist | `operations/demo-poc-checklist.md` | active | `release-manager` | owner-runnable demo pass/fail checklist with sign-off (Closes #185; the three per-sale secrets the demo carries, Refs #638) |
| Incident response | `operations/incident-response.md` | stub (not needed yet) | `release-manager` | incident roles, severity, and response flow |
| Release notes | `release/release-notes.md` | active | `release-manager` | per-release change entries: staff-visible effect, install/upgrade delta, rollback pointer, evidence state (Refs #646, #647, #631, #632, #634, #638, #774, #830, #831) |
| Rollback | `release/rollback.md` | active | `release-manager` | per-change rollback notes and the decision/verification/record rules around them (Refs #646, #647, #631, #632, #634, #638, #774, #830, #831) |

## Project

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| Plan | `project/plan.md` | active | `product-owner` | milestones from specs to pilot (Closes #63) |
| Risk register | `project/risk-register.md` | active | `product-owner` | live risk list (Closes #63) |
| Decision log | `project/decision-log.md` | active | `product-owner` | decision list pointing at ADRs (Closes #63) |
| Meeting notes | `project/meeting-notes.md` | stub (not needed yet) | `product-owner` | dated notes of owner decisions |
| Issue conventions | `project/issue-conventions.md` | active | `product-owner` | title+label convention for issues and PRs |
| Milestone conventions | `project/milestone-conventions.md` | active | `product-owner` | milestone naming, lifecycle, and bookkeeping rules (Closes #224) |

## User and Support

| Type | Path | Status | Owner | Purpose |
|---|---|---|---|---|
| User guide | `support/user-guide.md` | stub (not needed yet) | `content` | end-user instructions for the product |
| FAQ and troubleshooting | `support/faq-troubleshooting.md` | stub (not needed yet) | `content` | frequent questions and fixes |
| SLA and support policy | `support/sla-support-policy.md` | stub (not needed yet) | `product-owner` | support scope, response targets, and policy |

## Agentic template (reusable starter)

| Path | Purpose |
|---|---|
| `agentic-template/README.md` | template overview, audience, adoption checklist |
| `agentic-template/roles.md` | generalized role table + role file skeletons |
| `agentic-template/gate.md` | T0–T4 gate + worked example |
| `agentic-template/conventions.md` | artefact/commit/session naming, language, merge, verdict mechanics |
| `agentic-template/bootstrap.md` | step-by-step: new repo to first guarded PR |
| `agentic-template/extraction-plan.md` | options for a standalone template repo + open decision |

Harness docs live in this group (`agentic-template/`) and in the
harness paths themselves (`.opencode/`, `script/`, `template/`):
`ai-engineer` owns them and keeps the template and live copies in
sync in the same change.

## Standalone template (shipped, Closes #16)

| Path | Purpose |
|---|---|
| `template/README.md` | what the template is, prerequisites, quick start, payload table |
| `template/ONBOARDING.md` | new-project runbook: install, labels, AO registration, reviewer mode, guardrails, checklist |
| `template/AGENTS.md` | agent guide with `{{PROJECT_NAME}}`, `{{REPO_SLUG}}`, `{{DEFAULT_BRANCH}}`, `{{DOMAIN}}` placeholders, no project-specific rules |
| `template/.opencode/` | 12 role files, 8 skills (`project-verify` replaces `hotel-verify`; plus `go-module`, `node-module`, `spring-module`), commands, `opencode.jsonc` deny rules, `project-guard.ts` |
| `template/.github/` | issue form, blank-issue config, PR template |
| `template/docs/` | document index and taxonomy, role rules, conventions, starter group (extraction plan records the `template/` + AO-assets extraction) |
| `template/config/ao-project.jsonc` | full AO project config template (pool rules, harness/model examples, reviewers, intake, `autoReview`, `workersRequestReview`); applied with `--config-json` |
| `template/cues/` | 20 project-scoped rule cues (`name`/`date`/`supersedes` front-matter; newest cue wins) |
| `template/script/` | sanctioned wrappers (including `harness-conventions-check.sh`, `markdown-link-check.sh`, and `doc-pin-check.sh`) plus `install-template.sh` (copy without overwrite unless `--force`, placeholder substitution, `--dry-run`, idempotent, refuses non-git targets) and `install-cues.sh` (`--project <id> [--dry-run]`, idempotent, never duplicates) |

The `agentic-template/` starter above stays as the in-tree design
record; `template/` is the installable artefact (its
`agentic-template/extraction-plan.md` records the extraction).

## Other existing docs

| Path | Purpose |
|---|---|
| `ao-rules.md` | normative AO role rules (canonical roles, signatures, reviewer-must-differ) |
