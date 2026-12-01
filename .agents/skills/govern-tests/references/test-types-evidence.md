# Test types and evidence

Apply this reference when you record soak counts, decide which families a risk item requires, choose a test double or an environment, write or review a test, report a flake or regression result, or adapt the method to a special kind of system. It names the eight test families, what an agent may do in each without further approval, the doubles each forbids, the closing evidence each requires, the soak counts and statistics, and the adaptation profiles.

- [Test families](#test-families)
- [Autonomy, owner decisions and forbidden doubles](#autonomy-owner-decisions-and-forbidden-doubles)
- [Closing evidence per family](#closing-evidence-per-family)
- [Soak counts and statistics](#soak-counts-and-statistics)
- [Adaptation profiles](#adaptation-profiles)
- [Other conditions](#other-conditions)

## Test families

| Identifier | Family | Boundary it crosses |
| --- | --- | --- |
| `unit_property` | Unit and property-based | One function or module, in process |
| `component` | Component | A module or interface component with its real framework wiring: routing, serialization, rendering, state |
| `real_persistence_integration` | Real persistence and integration | A real datastore, queue, cache or file store engine |
| `cross_service_contract` | Cross-service contract | The interface between separately deployed consumers and providers |
| `browser_e2e` | Browser end-to-end, accessibility and layout | The user interface in a real browser, through to the stored state where the risk involves state |
| `security_authz_egress` | Security, authorization and egress | Identity, policy enforcement and outbound network control |
| `data_migration_compatibility` | Data migration and compatibility | Schema and data versions, and old and new versions running together |
| `load_resilience` | Load, capacity, resilience and fault injection | The running system under workload or disruption |

A family applies to a risk item when the item's failure can occur at, or be observed through, the boundary that family crosses.

## Autonomy, owner decisions and forbidden doubles

| Family | Agent may do within the approved slice | Needs the owner's decision | Forbidden test doubles |
| --- | --- | --- | --- |
| `unit_property` | Write, review, run and mutate locally | A production-code change; an ambiguous business rule | A double of the code under test; expected values copied from current output |
| `component` | Run with the real framework routing, serialization and rendering | Breaking encapsulation; adding a production seam | A replacement for the framework behavior the risk depends on |
| `real_persistence_integration` | Run against local ephemeral containers or isolated databases | Use of a shared database; resetting shared data; external resources | An in-memory substitute, or an engine or major version different from production; a mocked driver or data-access layer at the target boundary |
| `cross_service_contract` | Consumer tests and local schema checks | Changing a published contract another team owns; writing to a remote contract registry | A hand-written provider stub with no provider verification |
| `browser_e2e` | Run a local full stack with a headless browser; automated accessibility rules | The list of critical journeys; shared test accounts; visual baseline approval; judgments automated checks cannot make | A stubbed backend in a test claimed as end-to-end; network interception that replaces the response under test |
| `security_authz_egress` | Local permission-matrix, denial and egress-block tests | Active scanning of any shared system; changes to access policy | A mocked policy decision point, authentication layer or egress guard under test |
| `data_migration_compatibility` | Forward, rollback and mixed-version runs on synthetic data of production shape | Use of real data snapshots, masked or not; runs on non-local databases | A schema-only check without data; an engine different from production |
| `load_resilience` | Write scripts; local fault simulation; query-count and memory-bound assertions | Targets and service objectives; shared environment, run window, blast radius and abort condition | A stub of the dependency whose capacity or failure is under test; an exception thrown in test code in place of a real timeout when the claim concerns timeout handling |

- A double this table forbids earns no credit at the target boundary, even when a provider verification covers it.
- Ask for each owner decision at the gate that covers it: critical journeys, test accounts, baselines and service objectives at Gate 1 as binding facts; an ambiguous business rule as a disputed contract under the production code freeze; changes and environments at Gate 3.
- When the environment a family needs belongs to another team, produce the scripts and a proposal, and let the owning team run them.

## Closing evidence per family

A slice in a family closes only with this evidence, in addition to the Dossier's done condition:

- **`unit_property`:** cases that cover meaningful equivalence classes, boundaries or state transitions, with independently derived expected values or invariants. Keep each failing generated input as a fixed regression case.
- **`component`:** assertions on user-visible output or the emitted interface, never on private internals, with the real framework wiring.
- **`real_persistence_integration`:** the production engine and major version; transactions, rollback, unique and foreign-key constraints, and concurrent conflicts where the risk item names them; committed state checked through a separate connection.
- **`cross_service_contract`:** provider verification that runs in the provider's pipeline and fails on an incompatible change; semantic fields, such as error codes, idempotency keys and authentication headers, checked as well as the schema.
- **`browser_e2e`:** thin critical journeys only; user-facing locators, such as role, label or test identifier; assertions on the visible result, and on the stored state whenever the risk item depends on stored state (including read-only checks against stale or inconsistent stored values); isolated test data; no uncaught console error or server error on the main path. Choose browsers, viewports, locales, input methods and assistive technologies from the binding's supported platforms. For accessibility, zero critical or serious violations of the automated rule set, and a stated remainder that needs human evaluation.
- **`security_authz_egress`:** a role × resource × action matrix whose expected decisions come from the approved policy; denied and cross-tenant cases; no prohibited side effect on denial; outbound calls to unlisted destinations blocked.
- **`data_migration_compatibility`:** forward runs, and rollback where supported, on data of production shape; old and new versions reading and writing during the mixed-version window; reconciliation of counts or checksums; restart and resumption.
- **`load_resilience`:** before the run, a target from a service objective in the binding, the workload mix, scale, duration, baseline, an automated threshold and the differences from production. Measure throughput, tail latency and errors together. For fault injection, state the hypothesis, the steady-state measure, the blast radius and the abort condition. For a recovery claim, show that the disruption occurred, measure user impact and recovery time, and verify data integrity afterward. In local tests, prefer query-count and memory bounds to absolute time assertions.

## Soak counts and statistics

- **Soak counts.** Record a count for every family at Bind. Where the project has no better basis, propose these defaults: 10 runs for `unit_property`, `component`, `real_persistence_integration` and `security_authz_egress`; 5 for `cross_service_contract` and `browser_e2e`; 3 for `data_migration_compatibility` and for each threshold run of `load_resilience`; and 20 for any test of concurrency. Run in random order without retries.
- **First attempts.** Record first-attempt failures and reruns separately. A test that passes only on rerun counts as a first-attempt failure.
- **Independent trials.** A binomial confidence bound requires a defensible independent trial design: fresh state, varied order, and (where possible) varied worker and seed, with no shared mutable state, fixed seed, shared cache or clock artifact, or correlated external outage linking runs. Fresh state and varied order alone do not establish independence. For runs whose independence is not defensible, report the counts and state that they support no confidence bound.
- **Zero failures.** With zero failures in n independent trials, the one-sided 95% upper bound on the failure probability is `1 − 0.05^(1/n)`, about `3/n`. Write, for example, "0 failures in 30 trials; failure probability below 9.5% at 95% confidence".
- **Some or all failures.** With k failures in n independent trials (`0 < k < n`), report k out of n and the exact one-sided 95% binomial upper bound: the probability p at which k or fewer failures in n trials has probability 0.05 (for example, 1 failure in 30 trials gives about 14.9%). When `k = n` (all trials fail), report a 100% upper bound. Any failure fails the determinism check.
- **Regression.** Inspect the full diff for changes to production behavior, fixtures, CI test selection, thresholds and snapshots. Compare the affected suites with the baseline and explain each new failure. A claim about production behavior needs production evidence.

## Adaptation profiles

Apply each profile that `system.profiles` in the binding lists. When the task names a profile the binding does not list, propose it for Gate 1 and apply it only after approval. When profiles conflict, `safety_critical` takes precedence.

- **`safety_critical`:** adopt the obligations of the applicable standard for traceability, independence, records and release authority. Add any structural coverage the standard mandates, such as modified condition/decision coverage, as an extra floor beside the grade, never in place of it. Add formal analysis, simulation or hardware evidence where the standard requires it. Never propose `DEFERRED` or a lowered floor for a cell the standard mandates.
- **`legacy_without_seams`:** propose characterization tests at the outermost boundary, such as golden-master or recorded-traffic replay at the network, database or message boundary, as slices for Gate 2; write them only in Strengthen mode. Propose each seam refactor as a Mode B change for Gate 3. Have the owner settle disputed observed behavior before it becomes an acceptance criterion.
- **`stochastic`:** keep deterministic tests for the surrounding orchestration, tool-call contracts and authorization. Grade model-behavior risk items in the family whose boundary the evaluation crosses, with statistical evaluations as evidence: reference datasets, metamorphic relations, and judge calibration against known acceptable and unacceptable outputs. Before each run, declare the dataset, sample size, metric, pass threshold and confidence level; a result counts as evidence only under that declared rule, and the rule's verdict, not each output, must repeat across the soak runs. Code mutation does not measure model behavior; for `T0` model-behavior claims, satisfy **`T0` mutant check** in `references/rubric-and-calibration.md` with verifier-run known-bad behavioral cases or controlled perturbations under the predeclared statistical pass rule.
- **`prototype`:** assess `T0` cells first, and propose waivers that hold them at D2 and defer every other cell, each with a hard expiry date and the reopen trigger "first release to external users or scale-up", whichever comes first. Until those waivers take effect, keep every required cell in the matrix with the state its evidence supports, `UNKNOWN` where unassessed.

## Other conditions

- **Monolith or modular system:** for a boundary between modules in one deployment, grade contract tests at the module boundary in the `component` family, in place of `cross_service_contract`. A boundary with a separately deployed consumer or provider keeps its `cross_service_contract` cell.
- **Library, embedded component or offline tool:** bind to public interface behavior, supported runtimes or hardware, reference vectors, resource bounds and compatibility. Propose browser and service families as `N/A` only where those surfaces do not exist.
- **Provider or production condition that cannot be reproduced:** verify the strongest boundary you can reach, seek provider evidence or an authorized operational check, and keep the remaining exposure visible to the owner.
