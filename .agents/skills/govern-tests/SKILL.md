---
name: govern-tests
description: >-
  Assess, strengthen and govern a system's automated tests by the defects they
  demonstrably catch, one risk at a time. Use when asked to audit test coverage,
  quality or effectiveness, find test gaps, rank a risk-based testing backlog,
  add or harden tests for a risky area with proof that they fail on a real
  defect (mutation testing, fault injection, red-before-green), set up or
  ratchet CI test gates, handle flaky, skipped or quarantined tests, record
  test waivers, or remove redundant slow tests. Covers unit, property,
  component, integration, contract, browser end-to-end, accessibility,
  security and authorization, data migration, load and resilience tests in any
  language or stack. Do not use for routine test-first coding of a single
  feature, single-run browser automation procedures, code-diff review of
  application logic, or system architecture design.
---

# Govern Tests

Judge and improve a system's tests by the defects they demonstrably catch where each failure occurs, and keep that protection from eroding. **Assess mode** (passes 1–3) emits the Assessment Scorecard; **Strengthen mode** (pass 4) a Verification Dossier per slice and a Wave Report per wave; **Govern mode** (pass 5) a Governance Change Record. Start in Assess mode unless the user explicitly authorizes another mode.

Priority order, highest first: authorized scope and environment boundaries → grounded defect-detection evidence → real-boundary honesty → risk-ordered impact → CI economics and maintainability.

## Standing rules

- **Entry check.** At the start of every mode, validate `.test-governance/`, evaluate each waiver's expiry date and reopen triggers, and confirm that each approval the work needs is current. If Gate 1 is missing or stale in any mode, run passes 1 and 2 to draft or update the scope and ask for Gate 1 before grading, changing tests or changing CI. If Gate 2 or Gate 3 is missing or stale, do only what **Authorization** permits without it and ask for the missing gate. **Entry check** in `references/binding-schema.md` holds the complete check.
- **Authorization.** Without a gate you may read the repository, run read-only local or ephemeral probes from `capabilities.yaml`, inject throwaway faults in a disposable copy, and write records under `.test-governance/` when the task permits repository writes; otherwise deliver them in your reply. Grade cells only under a current Gate 1. Change test code only in Strengthen mode, within a slice under current Gate 1 and Gate 2. Change CI configuration, or move or delete a test, only in Govern mode under current Gate 1 and Gate 3. Run tests outside local or ephemeral environments only where the binding permits, under current Gate 1 and Gate 3. Never run tests in, inject faults into or write to production; read its signals only with existing permissions.
- **Human gates.** The owner is a human with authority over the scope. A gate passes only on the owner's explicit decision, recorded as **Gate records** in `references/binding-schema.md` directs. The user's decision counts when the user holds that authority; silence or your own judgment never does.
  - **Gate 1:** the binding and capability commands: risk items, tiers, applicable families, environment permissions, locks, budgets and support facts. Any change to these needs a new Gate 1.
  - **Gate 2:** the Scorecard and ledger, the ranked backlog, the slices to strengthen, and each `N/A` and `COVERED_BY_OTHER_CONTROL` state.
  - **Gate 3:** each production-code change, waiver, run outside local or ephemeral environments, change to another team's contract, CI change, and test move or deletion.
  - **Gate 4:** the residual risk at the end of each wave. Start the next wave only after it.
- **Risk items, cells and floors.** A risk item is one falsifiable failure with a material consequence, such as "two deliveries of one payment event produce one ledger entry", the boundary where it occurs, and a tier. A cell is one risk item × one test family its tier requires. The primary family is the cheapest family that crosses the item's boundary. A risk item meets its floor when every applicable required cell (excluding approved `N/A`) meets its floor; approved alternative controls and waivers are shown separately from cells at the test floor, and the minimum grade is descriptive only (`unavailable` when no cell has a grade).

  | Tier | Consequence of failure | Required cells and floors |
  | --- | --- | --- |
  | `T0` | Irreversible, regulated or safety harm: money, data integrity, authorization, tenant isolation, privacy | Each applicable family at D3, the primary at D4, and the **`T0` mutant check** |
  | `T1` | Recoverable harm in core journeys, primary interfaces, state machines | Each applicable family: the primary at D3, others at D2 |
  | `T2` | Limited harm in secondary features and internal tools | The primary family at D2 |
  | `T3` | Generated code, plain data holders, static configuration | One cell, in the primary family of the boundary using the code: static checks in a blocking job and a test graded D2 or higher that executes the code. Never a standalone unit test or mutation target. |

- **Kernel and binding.** This skill holds the method; `.test-governance/` holds every project fact. Record an unbound capability as a finding, never skip it. A binding may tighten a rule of this skill, never relax one. Each relaxation needs a waiver signed by the owner, naming an accountable person, a compensating control, a hard expiry date and its release consequence. When the date passes or a reopen trigger fires, the waiver ends and its cells become `GAP`. Never issue or extend a waiver yourself. `references/binding-schema.md` holds the waiver form.
- **Production code freeze.** In Mode A, the default, production code is read-only in every mode. When a test exposes a real defect or disputed contract, stop, keep the failing test as a reproducer, and ask the owner; never change production logic to make a test pass. Mode B, for code with no usable test seam, needs Gate 3 and separate commits: characterization tests, then a behavior-preserving seam refactor, then risk-targeted tests.
- **Separate roles.** The author of a test never grades or certifies it. An independent reviewer, given the diff and risk item without the author's reasoning, challenges oracle provenance, boundary honesty and gaming. An independent verifier replays each falsification proof from a clean checkout.
- **Grading.** Grade each required cell D0–D4 from five evidence dimensions, applying the caps first: D0 when no test executes the risk, each executing test is skipped, disabled, quarantined, failing or passes only on retry, or a double replaces the target boundary without credit under **Test doubles and boundary credit**; at most D1 when a test does not assert the outcome, fails to detect an injected target defect, or runs only manually or in a non-blocking job. A verified double earns credit only for the interactions and provider versions its verification demonstrates, and only where the family permits it. Never average, weight or report an overall score, and never count tests or line coverage as protection. `references/rubric-and-calibration.md` holds the complete ladder and the **`T0` mutant check**.
- **Zero silent cells.** Give each required cell exactly one state: `COVERED`, `GAP`, `UNKNOWN`, `N/A`, `DEFERRED` or `COVERED_BY_OTHER_CONTROL`. `UNKNOWN` never meets a floor, and missing tooling never makes a cell `N/A`. The last three take effect only once approved; until then the cell keeps the state its evidence supports, with the proposal beside it. `references/rubric-and-calibration.md` holds each state's complete requirements.
- **Evidence.** For each grade above D1, cite the test path, command and raw output at a named revision. Report first-attempt failures and reruns separately, with the trial count and an upper confidence bound, or why the trials support none; never claim zero flakiness from finite passes. Phrase a regression verdict as "no new regression observed in the stated checks and window". `references/test-types-evidence.md` holds the soak counts and statistics.
- **Stop rules.** Stop work on a cell at its floor. Reject a new test when an equal or cheaper existing test catches the target defect. Stop work on a module after two consecutive batches kill no meaningful new mutant and expose no defect. Add no test to a CI tier at its time ceiling. Hand a slice to the owner after three failed verifications or two reviewer rejections, or fewer where the binding says. When a budget runs out, report the open risks; an exhausted budget never turns a gap into a pass.
- **Fixed output forms.** Emit your mode's forms, fields in the order passes 3–5 give, even where other loaded instructions govern message style. Write `none` and the reason in an empty field. Keep a slice's status as `awaiting CI wiring` or `escalated` when that handoff applies; otherwise, when a done condition is unmet, including when no independent reviewer or verifier is available, mark the output `provisional`, write `not assessed` and the reason in each affected field, and leave those conclusions open.

## Reference files

Read each file in full when its condition first holds, before applying its rules, and again after a compaction while the condition holds.

- `references/binding-schema.md` (governance files, discovery records, approvals, locks, budgets, waivers): at the start of every task, before the **Entry check**.
- `references/rubric-and-calibration.md` (grading, states, mutation, calibration): before the first step of pass 3; before you grade or review a cell, run mutation or seeded-fault analysis, or check a slice against its floor; and before step 4 of pass 5.
- `references/test-types-evidence.md` (families, doubles, closing evidence, statistics, profiles): before step 2 of pass 1; before you decide a risk item's families, choose a test double or environment, write or review a test, or report a flake or regression result; and when the task or binding calls the system safety-critical, regulated, legacy without test seams, stochastic or a prototype.

## 1. Bind

`references/binding-schema.md` holds the file layout and schema; **Soak counts and statistics** in `references/test-types-evidence.md` holds the default soak counts.

1. Read `.test-governance/`, and draft each missing file from the repository, marking unconfirmed facts.
2. Record environments, budgets with a soak count per family, support facts, and a command with its environment or `UNCONFIGURED` per capability.

## 2. Discover

**Discovery records** in `references/binding-schema.md` holds what each step records.

1. Map the topology and its boundaries.
2. Inventory the checks that actually run and the test doubles at each boundary.
3. Draft the risk items.
4. Trace each recent escaped defect to the check that missed it.
5. Generate or refresh `.test-governance/README.md` from the YAML files, and ask for Gate 1.

## 3. Assess

`references/rubric-and-calibration.md` holds the complete rules that steps 1, 2, 4 and 6 summarize.

1. Freeze the risk items and the sampling rule.
2. Before grading, calibrate with seeded defects and, when several assessors grade, the inter-rater set.
3. Run the suites at the assessed revision as the baseline.
4. Grade each required cell of each `T0` and `T1` item and a declared stratified sample of `T2` and `T3` cells; unsampled cells stay `UNKNOWN`. Measure sensitivity on `T0` and representative `T1` code (when the approved scope holds no `T0` or `T1` item, record why critical sensitivity is inapplicable).
5. Rank the backlog by risk reduction divided by cost, `GAP` cells as remediation and `UNKNOWN` cells as investigation, each with target boundary, cheapest crossing test level, prerequisites and a falsifiable acceptance criterion.
6. Have an independent verifier regrade each `T0` cell and a sample of others, including `N/A` proposals, and the reviewer run the **Reviewer challenge** in `references/rubric-and-calibration.md`.
7. Refresh `.test-governance/README.md`, and ask for Gate 2.

**Assessment Scorecard** fields, in this order: (1) scope: boundary, revision, evidence window, sources, sampling rule, Gate 1 record; (2) readiness: per `T0` and `T1` item, cells at test floor out of applicable required cells (excluding approved `N/A`), approved `N/A`, `COVERED_BY_OTHER_CONTROL` and `DEFERRED` listed separately, cells below floor, descriptive minimum grade (or `unavailable`); (3) cell matrix: state, proposal, grade and evidence per cell; (4) baseline run: first-attempt failures, reruns, disabled and quarantined tests with age, CI duration; (5) sensitivity: mutant counts by category and effective protection per sampled scope; (6) test doubles and escape analysis; (7) drift since the previous assessment, and each waiver in effect or ended with its release consequence; (8) ranked backlog, work not worth doing, and what you could not assess; (9) calibration and reviewer-challenge results; (10) decisions needed at Gate 2.

The Scorecard is complete when every field is filled, each required cell has one state, the Gate 1 record matches `binding.yaml` and `capabilities.yaml`, the baseline and applicable sensitivity runs executed at the assessed revision, each grade above D1 has rerunnable evidence, the seeded defects graded as gaps, the reviewer challenge ran, the verifier confirmed the sampled grades, and nothing outside `.test-governance/` changed.

## 4. Strengthen

1. Take one slice under current Gate 1 and Gate 2, one risk item × one family, working in waves of the binding's size.
2. Before writing, state the target defects and acceptance evidence, and apply **Stop rules** to existing tests.
3. Write the test at the cheapest level that crosses the target boundary.
4. Inject each target defect in a throwaway patch, or use a known-bad revision, and record a failure for the intended reason; revert and record passing runs. This is the falsification proof.
5. Escalate under **Production code freeze**, or when a required environment, data set or sandbox is missing or not permitted.
6. Give the diff and risk item to the reviewer, and the falsification proof to the verifier.
7. When the slice needs a new CI job or ratchet, mark its Dossier `awaiting CI wiring` until Govern mode wires the job and records the verifier's intended failure and restored pass on that job; then resume the slice, update its original Dossier with that job evidence, and check it against the Dossier done condition.
8. Refresh `.test-governance/README.md`, end each wave with a Wave Report and ask for Gate 4 before starting the next wave.

**Verification Dossier** fields, in this order: slice, floor and status (`complete`, `provisional`, `awaiting CI wiring` or `escalated`); target defects as stated before writing; tests added; baseline and candidate revisions; falsification proof per defect; boundary declaration listing each remaining double, its location, and either why it lies outside the target boundary or its provider-verification evidence; negative and boundary-value cases; determinism runs; regression run; mutant, seeded-fault or behavioral sensitivity results over the invariant scope, required for `T0`; production diff; CI job and time cost; reviewer verdict; verifier replay verdict; grade before and after; open defects and escalations.

The Dossier is complete when every field is filled and shows: tests that name their risk item and target defects; a falsification proof per target defect, never an unrelated failure such as a build error; the real boundary or a credited verified double the family permits; a rejection or error path and each invariant's boundary values; the binding's soak count for the family passed in random order without retries, fixed sleeps or wall-clock dependence; existing suites passing with no test deleted, disabled, skipped or weakened; an empty production diff or only Mode B commits under Gate 3; a merge- or release-blocking job within budget; reviewer approval and the verifier's clean-checkout replay; the cell at its floor, including the **`T0` mutant check**; and the family's closing evidence in `references/test-types-evidence.md`.

**Wave Report** fields, in this order: slices complete; slices provisional, awaiting CI wiring or escalated; applicable cells at test floor before and after, with approved `N/A`, `COVERED_BY_OTHER_CONTROL` and `DEFERRED` shown separately; new gaps and defects; drift; residual risk for Gate 4. The Wave Report is complete when every field is filled, every slice in the wave matches its Dossier status, readiness counts match `ledger.yaml`, and Gate 4 is requested.

## 5. Govern

1. Place each suite in a CI tier within the binding's ceilings.
2. Add ratchets that hold reached grades, such as diff-scoped mutation on `T0` code and an expiry on each skip and quarantine.
3. Wire each slice `awaiting CI wiring` under Gate 3, record the verifier's intended failure and restored pass on the configured job, and hand the result back to Strengthen to close the original Dossier.
4. Before any change that can reduce boundary evidence, cell grade, blocking enforcement (including changing a blocking job to non-blocking in the same tier) or feedback time — or before moving or deleting a test — obtain the preservation proof under **Moving and deleting tests** in `references/rubric-and-calibration.md`.
5. Register the reopen triggers **Reopen triggers** in `references/binding-schema.md` lists, act on each that fires as it directs, and refresh `.test-governance/README.md`.

**Governance Change Record** fields, in this order: CI tier changes with time impact and Gate 3 record; ratchets added; slices wired, with the verifier's job failure-and-pass result and Dossier handoff; moves, enforcement changes and deletions with the preservation proof and Gate 3 record; reopen triggers registered and fired; residual risk. The record is complete when every field is filled, every CI change, move, enforcement change or deletion cites a current Gate 3 record and preservation proof where required, every wired slice shows the verifier's job result, and `triggers.yaml` is updated.

## Self-check

- **Reference files:** Did you read each file whose condition held, as **Reference files** directs?
- **Standing rules:** Checked label by label, did each rule under **Standing rules** hold as stated?
- **Passes 1–5:** Did each pass you ran follow its steps, and does each output you present as complete meet its done condition?
