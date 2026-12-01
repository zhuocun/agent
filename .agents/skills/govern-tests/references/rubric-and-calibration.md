# Rubric and calibration

Apply this reference when you grade or review a cell, run mutation or seeded-fault analysis, check a slice against its floor, calibrate an assessment, or move or delete a test. It defines the D0–D4 ladder, the evidence behind each grade, credit for test doubles, the requirements of each cell state, the metrics that never count as evidence, mutation reporting and the **`T0` mutant check**, calibration, and the proof needed before a test is moved or deleted.

- [Defect-detection ladder](#defect-detection-ladder)
- [Evidence dimensions](#evidence-dimensions)
- [Test doubles and boundary credit](#test-doubles-and-boundary-credit)
- [Cell states](#cell-states)
- [Banned metrics](#banned-metrics)
- [Mutation analysis](#mutation-analysis)
- [`T0` mutant check](#t0-mutant-check)
- [Effective protection](#effective-protection)
- [Anti-drift](#anti-drift)
- [Calibration](#calibration)
- [Moving and deleting tests](#moving-and-deleting-tests)
- [Recalibration signals](#recalibration-signals)

## Defect-detection ladder

Apply the caps in order before awarding any higher grade:

1. **D0 cap.** No test executes the risk; or each test that does is skipped, disabled, quarantined, failing or passing only on retry; or it replaces the target boundary with a double that **Test doubles and boundary credit** does not credit (any forbidden or unverified double).
2. **D1 cap.** A test executes the code without asserting the outcome, fails to fail under an actual injected target defect (`sensitivity: missing`), or runs only manually or in a job that blocks neither merge nor release. An untried fault (`sensitivity: unknown`) does not trigger the D1 cap; under **Evidence dimensions**, it caps the cell at D2 because D3 requires `sensitivity: demonstrated`.

A test that no cap holds back earns the highest grade whose conditions it meets:

| Grade | Conditions |
| --- | --- |
| D2 | Asserts the correct outcome with an independent oracle on the main path, at the real boundary or a credited double, and passes deterministically in a merge- or release-blocking job. |
| D3 | D2, and fails for the intended reason under each injected target defect, covers rejection or error paths and the invariant's boundary values, and passes the family's soak count in random order without retries. |
| D4 | D3, and a ratchet in CI, such as diff-scoped mutation or contract verification, or a production signal holds the grade on every change. |

## Evidence dimensions

Rate each dimension for each claim as `demonstrated`, `partial`, `missing` or `unknown`, with a reference and a reason.

| Dimension | Question to answer |
| --- | --- |
| Oracle | What observable result distinguishes correct behavior from failure, and where did the expectation come from? |
| Boundary fidelity | Which code, process, storage engine, browser, policy or deployed version took part, and which parts were simulated? Could a substitution remove the failure mechanism? |
| Sensitivity | Which historical defect, injected fault, negative case or known-bad result did the check distinguish, and did it fail for the intended reason? |
| Operational use | On which changes and versions does the check run, who sees its first failure and how soon, and can a retry, skip or release rule hide it? |
| Evidence quality | Can another person reproduce or inspect the result? Which revision, sample, time window, environment differences and uncertainty limit the conclusion? |

- Any grade above D1 needs evidence quality `demonstrated`.
- D2 needs oracle and boundary fidelity `demonstrated`.
- D3 and D4 also need sensitivity and operational use `demonstrated`.
- A required dimension rated `partial`, `missing` or `unknown` caps the cell one grade below the grade that needs it.

**Oracle provenance.** An expected value copied from the implementation's current output is not an independent oracle. Give it an independent basis: a requirement, a contract, a standard, a reference implementation or the owner's confirmation. Treat a snapshot or golden file accepted without such a basis as copied output.

**Three levels of observation.** Keep these apart in every claim: a check found in source, a check observed running, and a check shown to detect the claimed fault. Only the third supports sensitivity.

## Test doubles and boundary credit

- The target boundary is the boundary where the risk item's failure occurs. A test double there earns credit only when it is a verified double and the family's row in `references/test-types-evidence.md` does not forbid it.
- A verified double is one that a contract or provider verification check, running in a blocking CI job, ties to the real dependency. It earns credit only for the interactions that verification exercised and only for the provider versions it ran against. Any other interaction through the double grades as if no test existed.
- A test earns credit only in the family whose boundary it really crosses. A test named as an integration test that mocks the database driver earns credit as a unit test and grades D0 in the integration cell. Classify each suite by the boundary it exercises at run time, never by its folder or file name.

## Cell states

| State | Requirements |
| --- | --- |
| `COVERED` | The cell meets its floor, with evidence for each grade condition; for a `T0` cell, the **`T0` mutant check** passed. A `T3` cell is `COVERED` when static checks run in a blocking job and a test graded D2 or higher in the parent risk item's primary family executes the `T3` code. |
| `GAP` | The cell is below its floor. It enters the backlog as remediation. |
| `UNKNOWN` | The cell was not assessed, was outside the sample, or depends on an unconfigured capability or an unreadable trigger source. Name the missing observation and who can obtain it. It does not meet its floor and enters the backlog as investigation. |
| `N/A` | Structural proof that the surface does not exist, such as no browser interface, and a recorded Gate 2 approval. Missing tooling never qualifies. |
| `DEFERRED` | A waiver in effect as `references/binding-schema.md` defines it. |
| `COVERED_BY_OTHER_CONTROL` | A named non-test control, such as reconciliation, a canary or an alert, evidence that it detects the failure, and a recorded Gate 2 approval. |

Report readiness per risk item over the frozen required cells: exclude approved `N/A` cells from the applicable denominator while keeping them visible, count cells meeting their test floor (`COVERED`) out of applicable required cells, list approved `COVERED_BY_OTHER_CONTROL` and `DEFERRED` cells separately beside the count, and list cells below floor (`GAP` and `UNKNOWN`). Report the minimum grade over graded cells as a description beside it, or `unavailable` with the reason when no cell holds a grade.

## Banned metrics

None of these may serve as a target, as evidence of protection, or as an input to a grade:

- Line or branch coverage. Use coverage only to find `T0` and `T1` code that no test executes, and as the coverage term of **Effective protection**.
- Test count, and the ratio of test code to production code.
- A headline pass rate that hides skips, quarantines and retries.
- Fixed ratios between test levels.
- A mutation score for the whole repository.
- A count of interfaces or journeys "with a test" when the test checks only a status code or a non-empty response.
- An assertion on how often a mock was called, used as the only oracle.

## Mutation analysis

- **Scope.** In an assessment, mutate a stratified sample of `T0` and `T1` code. In a slice, mutate the lines the change touches and the invariant's code. Never set a target for a whole-repository score.
- **Five categories.** Report each count separately:
  - `killed`: the unmutated baseline passes, and with the mutant a test fails at an assertion or expected-error check for the intended reason.
  - `surviving`: the mutant ran under tests and no test failed for that reason.
  - `uncovered`: no test executed the mutated code.
  - `invalid`: the mutant did not compile or start; it never counts as a kill.
  - `unresolved`: the run timed out or errored without a verdict.
- **Equivalent mutants.** Exclude a surviving mutant as equivalent only with a written reason that no observable behavior differs, such as a change to log wording, accepted by the independent reviewer.
- **No mutation tool.** Apply three to five domain-specific seeded faults per scope instead, such as a removed guard, a flipped boundary, a dropped rollback, an altered permission or a swallowed error. Report them in the five categories, and mark the sensitivity result as lower confidence. For `T0` cells, the exhaustive fallback in **`T0` mutant check** takes precedence.
- **Boundary faults.** For integration risks, inject timeouts, duplicate deliveries, reordering and partial failures at the boundary as the equivalent of mutation.

## `T0` mutant check

A `T0` cell meets its floor only when this check passes:

1. Take the invariant scope from the risk item's `invariant_code` before the run (or, for a model-behavior claim under the `stochastic` profile, the declared model-behavior evaluation scope).
2. The verifier, not the test's author, produces valid sensitivity evidence across the whole scope:
   - For deterministic code with a mutation tool, run mutation over `invariant_code`. A run with zero valid evaluated mutants (for example, only `invalid` mutants) never satisfies this check; fall back to exhaustive seeded faults.
   - Without a usable mutation tool, the verifier chooses seeded faults covering every guard, boundary comparison, error path, rollback and permission check in the scope (taking precedence over the three-to-five seed count in **Mutation analysis**).
   - For a `T0` model-behavior claim under the `stochastic` profile (where code mutation does not measure model behavior), the verifier runs known-bad behavioral cases or controlled perturbations (prompt, retrieval, model or threshold changes) under the predeclared statistical pass rule and confirms the check rejects them.
3. Count kills only as **Mutation analysis** defines them. Rerun each `unresolved` mutant at most once within the command's approved `budget_sec` (never exceeding the declared budget without a Gate 1 budget update); count any mutant that remains `unresolved` or exceeds budget as `surviving`, keeping the unverified scope visible.
4. The check passes when at least one valid mutant, seeded fault or behavioral perturbation was evaluated across the declared invariant scope, no mutated code is `uncovered`, and every `surviving` case is either killed by a new test or justified as equivalent or harmless in writing, with the independent reviewer's acceptance.
5. A non-equivalent surviving case or unavailable sensitivity evidence is a residual detection gap. The cell stays `GAP` until a Gate 3 waiver makes it `DEFERRED`, and readiness shows it.

## Effective protection

Report `effective protection = coverage × fault-detection rate` for each sampled scope as a diagnostic, never as a target or grade input.

- Coverage is executed lines divided by executable lines in the sampled scope.
- Fault-detection rate is `killed ÷ (killed + surviving)` in the same scope.
- For example, 92% coverage with an 18% fault-detection rate gives 16.6%.
- When either denominator is zero, report effective protection as unavailable, with the reason.

## Anti-drift

- Freeze the risk items and the sampling rule before grading, and record the binding digest and the sample counts in the ledger.
- In each later assessment, list every risk item added, removed or reclassified, and every cell moved to `N/A`, `DEFERRED` or `COVERED_BY_OTHER_CONTROL`, each with its reason and approver.
- Report a grade change that comes only from reclassification as reclassification, never as improvement.

## Calibration

Finish the first two checks before you grade any cell.

- **Seeded defects.** Seed two or three known defects in a disposable copy, in code whose risk items you will grade, and record them in `calibration/`. If the rubric does not grade their cells as gaps, correct the grading before you continue.
- **Inter-rater set.** When more than one assessor grades for a system, two assessors grade a common set independently, without seeing each other's grades. The set holds at least a strong check, a misleading green check, a real escaped defect and a justified exclusion. Resolve each disagreement against the evidence. When assessors disagree repeatedly about what "adequate" means, revise the criterion before grading. Keep the set in `calibration/`.
- **Reviewer challenge.** After grading, the reviewer tests one claim that a `T0` or `T1` cell is `COVERED`, by replaying a fault or an independently chosen case. When no `COVERED` critical claim exists, the reviewer challenges the highest-graded `T0` or `T1` cell and records that no claim of adequate critical protection existed. When the approved scope contains no `T0` or `T1` item at all, the reviewer challenges the strongest applicable claim in the assessed scope and records why critical sensitivity is inapplicable. Record the result in the Scorecard.

## Moving and deleting tests

Before any change that can reduce boundary evidence, cell grade, blocking enforcement (including replacing a blocking job with a non-blocking job in the same CI tier) or feedback time — including moving a test to a slower CI tier or another level, or deleting it — the verifier shows, for each cell the test supports:

- The remaining tests catch each target defect the test catches, by replaying the same injected defects.
- The remaining tests cross the same boundary with the same credit, and the cell keeps its grade and floor.
- The remaining tests run at the same or a stronger blocking level, and report a failure no later than the required feedback time.

Without that proof, the change, move or deletion does not proceed.

## Recalibration signals

- When reviewers and verifiers never reject work, have the owner audit a sample, because the gates may be too weak.
- When human reviewers often reject tests for brittleness or coupling to private internals, add those failure patterns to the reviewer's checks.
- When pull-request time or flake rework rises after a wave, propose moving heavy suites to nightly or release tiers at Gate 3, and keep fast contract and component checks in pull requests.
- When incident history is absent, increase the mutation and fault-injection samples in place of escape analysis.
