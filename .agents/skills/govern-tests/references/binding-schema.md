# Binding schema

Apply this reference to every file under `.test-governance/` in the target repository. It sets the files and their fields, the entry check, how a gate record identifies what it approved, the rules for locks and budgets, what Discover records, and the forms of waivers, reopen triggers and gate records. Every value in angle brackets is a placeholder for a project fact; the skill itself never supplies one.

- [Files](#files)
- [Entry check](#entry-check)
- [Locks and budgets](#locks-and-budgets)
- [binding.yaml](#bindingyaml)
- [Discovery records](#discovery-records)
- [Capabilities](#capabilities)
- [Ledger](#ledger)
- [Waivers](#waivers)
- [Reopen triggers](#reopen-triggers)
- [Gate records](#gate-records)

## Files

```text
.test-governance/
  README.md          concise, human-readable overview derived from the YAML files
  binding.yaml       project facts and risk items that Gate 1 approves
  discovery.yaml     topology, check inventory, test doubles and escapes
  capabilities.yaml  abstract capability names bound to commands
  ledger.yaml        cells, grades, states and proposals
  waivers.yaml       waivers, drafted or signed
  triggers.yaml      registered reopen triggers
  approvals.yaml     gate records, appended and never edited
  assessments/       one Assessment Scorecard per assessment
  dossiers/          one Verification Dossier per slice
  waves/             one Wave Report per wave
  governance/        one Governance Change Record per change set
  calibration/       seeded defects and the inter-rater set
```

- Keep every file under version control.
- Maintain `README.md` alongside the YAML files whenever any pass writes or updates `.test-governance/`. Keep it concise and easy for a human to scan: system scope and boundaries, risk inventory grouped by tier in plain language, key gaps and unconfigured capabilities, current readiness, and open gate decisions. Derive it strictly from the YAML files — never as a competing source of truth — and omit raw file hashes and machine boilerplate.
- Never store a credential value, personal data or unredacted production data in these files. Name a secret by the store that holds it.
- Keep one set of files per system. A system that spans several repositories keeps them in one repository and lists the others under `system.repositories`.

## Entry check

Run these checks at the start of every mode, and report each failure as a finding:

1. **Validation.** Every file parses. `binding.yaml` holds every key in its example. Every boundary and every `T0` and `T1` risk item names an accountable role. Every capability has a command with a permitted `environment` (`local_ephemeral` or `shared_test`) or `UNCONFIGURED`. No `tightenings` entry loosens a rule, and `environment_permissions.production` is `forbidden`. No file holds a credential value, personal data or unredacted production data.
2. **Gate 1 currency.** Compute the SHA-256 digests of the bytes of `binding.yaml` and `capabilities.yaml`. Gate 1 is current only when the latest Gate 1 record's digests in `approves` match both files. Any edit to either file — including a risk item, tier, budget, capability command, execution environment, lock or `budget_sec` — makes Gate 1 stale until a new Gate 1 record approves it. Runtime command confirmations and run history live in `discovery.yaml` and run records, not in `capabilities.yaml`, so normal runs do not invalidate Gate 1. If Gate 1 is missing or stale in any mode, run passes 1 and 2 and ask for Gate 1 before grading, changing tests or changing CI.
3. **Gate 2 currency.** A slice or approved `N/A` / `COVERED_BY_OTHER_CONTROL` state is current only while a Gate 2 record lists its scope, the Gate 1 record it rests on is still current, and `ledger.yaml`'s approved snapshot matches the Gate 2 record's `approves.ledger.yaml` digest (or no approved slice scope, tier or disposition has changed since that snapshot).
4. **Gate 3 and Gate 4 currency.** A Gate 3 record requires a current Gate 1 record and covers only the exact change, waiver, non-local environment run, CI change, move or deletion it names. A Gate 4 record closes only the wave it names.
5. **Waivers and triggers.** Evaluate each signed waiver's expiry date and reopen triggers first, then each entry in `triggers.yaml`, as **Waivers** and **Reopen triggers** direct. When an event both ends a waiver early and fires a generic trigger for the same cell, the ended waiver's `GAP` takes precedence over `UNKNOWN`. Report a trigger whose source you cannot read as a finding, and set the cells it covers (when not already `GAP` from an ended waiver) to `UNKNOWN`.

## Locks and budgets

- Before you run a command whose capability declares a lock, run the lock's `acquire` command; run its `release` command afterward, also when the command fails. When you cannot acquire the lock within the command's budget, record the run as unresolved.
- Stop a command that runs past its `budget_sec`, and record its result as unresolved, never as passed.
- Track the time you spend on each slice. At `budgets.agent_time_per_slice_min`, stop the slice under **Stop rules** and report what remains.
- Before you add a test to a CI tier, add its measured duration to the tier's current duration from CI history, and compare the sum with the tier's ceiling.
- Count failed verifications and reviewer rejections per slice against `budgets.circuit_breaker`.

## binding.yaml

```yaml
schema_version: 1
system:
  name: "<system name>"
  profiles: []          # any of: safety_critical, legacy_without_seams, stochastic, prototype
  repositories: ["<repository>"]
  boundaries:
    - id: B-01
      kind: "<http_api | rpc | datastore | queue | cache | browser_ui | file_store | external_service | module | other>"
      description: "<what crosses this boundary>"
      deployment: "<separately deployed | same process>"
      accountable: "<team or role>"
      confirmed: false  # true once observed in code, configuration or a run
risk_items:
  - id: R-001           # never reused
    statement: "<falsifiable failure statement>"
    consequence: "<who is harmed, how, and whether it is reversible>"
    tier: T0
    boundary: B-01
    accountable: "<role>"
    invariant_code: ["<paths of the code that enforces the invariant>"]
    existing_controls: ["<control>"]
    sources: ["<incident, support report, failure scenario or requirement>"]
    required_families: [unit_property, real_persistence_integration]
    primary_family: real_persistence_integration
    parent_risk_item: null   # for T3 items: the risk item whose boundary uses the code
support:
  critical_journeys:
    - id: J-01
      description: "<journey>"
      risk_items: [R-001]
  service_objectives:
    - id: SLO-01
      metric: "<metric>"
      target: "<target value>"
      window: "<measurement window>"
  test_accounts:
    - name: "<account name>"
      environment: "<environment>"
      secret_store: "<name of the store that holds the credential>"
  visual_baselines: "<location of approved baselines, or none>"
  supported_platforms:
    browsers: ["<browser and version>"]
    viewports: ["<width x height>"]
    locales: ["<locale>"]
    assistive_technologies: ["<technology>"]
    runtimes: ["<runtime and version>"]
environment_permissions:
  local_ephemeral: allowed
  shared_test: requires_gate_3
  production: forbidden
budgets:
  ci_time_ceiling_sec: { pull_request: 600, nightly: 3600, release: 7200 }
  agent_time_per_slice_min: 120
  soak_runs:
    unit_property: 10
    component: 10
    real_persistence_integration: 10
    cross_service_contract: 5
    browser_e2e: 5
    security_authz_egress: 10
    data_migration_compatibility: 3
    load_resilience: 3
    concurrency: 20
  circuit_breaker: { verification_failures: 3, reviewer_rejections: 2 }
  wave_size: 5
tightenings:
  - rule: "<bold label or pass number of the tightened rule>"
    value: "<the stricter value>"
    reason: "<why>"
```

The numbers in `budgets` show the form only; record the project's values. `references/test-types-evidence.md` gives the default soak counts to propose when the project has no better basis.

| Field | Meaning |
| --- | --- |
| `system.profiles` | The adaptation profiles that apply; empty when none does. |
| `boundaries[].deployment` | Whether the two sides deploy separately; it decides whether a contract cell belongs to `cross_service_contract`. |
| `risk_items` | The frozen risk list. A change to any risk item needs a new Gate 1, and the next Scorecard lists it as drift. Retire an ID instead of reusing it. |
| `risk_items[].required_families` | The families whose cells the tier requires; for `T3`, only the primary family of the parent risk item's boundary. |
| `support` | The Gate 1 facts that test families depend on: journeys, service objectives, test accounts, baselines and supported platforms. |
| `budgets.circuit_breaker` | A binding may lower these counts, never raise them. |
| `tightenings` | Rules of the skill that this project makes stricter. A value that loosens a rule is invalid here; it needs a waiver. |

## Discovery records

`discovery.yaml` holds what pass 2 finds; record each item with its source.

- **Topology:** entry points, data stores, queues, caches, external dependencies, trust boundaries and deployment transitions, each mapped to a boundary ID.
- **Check inventory:** every check that actually runs locally, in pull requests, in releases, on schedules and by hand, reconciled with the CI configuration. Record for each its trigger, whether it blocks merge or release, its skips, retries and quarantines with their age, and whether a release can bypass it.
- **Test doubles:** each double at each boundary, and the check, if any, that ties it to the real dependency.
- **Risk sources:** user journeys, data lifecycles, trust boundaries, incidents, support reports and plausible failures that have never occurred. Draft each risk item in `binding.yaml` from them.
- **Escapes:** for each recent escaped defect, the invariant that failed, the earliest point that could have detected it, and why existing checks missed it. With no incident history, record a structured list of failure scenarios and state that no history exists.

- **Capabilities confirmed:** for each capability observed running, whether its command succeeded at a recorded revision, kept here rather than in `capabilities.yaml` so observation does not invalidate Gate 1.

## Capabilities

```yaml
run_unit:
  cmd: "<command>"
  environment: local_ephemeral    # local_ephemeral | shared_test
  budget_sec: 300
start_real_datastore:
  cmd: "<command>"
  environment: local_ephemeral
  lock: { acquire: "<command>", release: "<command>" }
  budget_sec: 300
run_mutation_diff: { cmd: UNCONFIGURED }
```

| Name | What the command does |
| --- | --- |
| `run_unit` | Runs unit and property-based tests, optionally for a file set. |
| `run_component` | Runs component tests with the real framework wiring. |
| `start_real_datastore` | Starts an ephemeral datastore, queue or cache of the production engine and major version. |
| `run_integration` | Runs tests against the real persistence and integration boundaries. |
| `run_contract_consumer` | Runs consumer contract tests and saves their expectations. |
| `verify_contract_provider` | Verifies a provider version against consumer expectations. |
| `run_browser_e2e` | Runs browser journeys against a local or ephemeral full stack. |
| `run_accessibility` | Runs the automated accessibility rule set. |
| `run_security_authz` | Runs the permission matrix, denial and egress tests. |
| `run_migration` | Runs forward, rollback and mixed-version migration tests. |
| `run_load` | Runs a declared workload against a permitted environment. |
| `inject_fault` | Applies a named fault, such as a timeout, duplicate delivery or partial failure, at a boundary. |
| `run_mutation_files` | Runs mutation analysis on a file set. |
| `run_mutation_diff` | Runs mutation analysis on the lines a change touches. |
| `report_coverage` | Reports line and branch coverage per file. |
| `read_ci_history` | Exports CI job durations, first-attempt failures, reruns, skips and quarantines for a time window. |

- Name a project-specific capability with the prefix `x_`.
- Write `cmd: UNCONFIGURED` for a capability the project needs but has not bound. Report it as a finding, and set each cell that needs it to `UNKNOWN`.
- Check `environment` before running any capability: only `local_ephemeral` read-only probes may run before Gate 1; any `shared_test` capability requires Gate 3; never bind or run a production capability.
- Record command confirmation in `discovery.yaml` after a run succeeds; until then, cite the command as unconfirmed.
- Produce graded evidence only with a Gate 1–approved command in this file. Add a new or edited command as a proposal for a new Gate 1, and list the addition in your output.

## Ledger

```yaml
frozen:
  binding_sha256: "<digest of binding.yaml>"
  gate_1_record: G1-2026-001
  sampling_rule: "<how T2 cells were sampled>"
  sample: { sampled: 0, total: 0 }
cells:
  - risk_item: R-001
    family: real_persistence_integration
    primary: true
    state: GAP          # COVERED | GAP | UNKNOWN | N/A | DEFERRED | COVERED_BY_OTHER_CONTROL
    proposed_state: null
    proposal_basis: null
    grade: D1
    dimensions: { oracle: demonstrated, boundary_fidelity: missing, sensitivity: unknown, operational_use: partial, evidence_quality: demonstrated }
    evidence: ["<test path>", "<command>", "<output link>", "<revision>"]
    backlog_kind: remediation    # remediation for GAP, investigation for UNKNOWN, null otherwise
    approval: null      # gate record ID for N/A, DEFERRED or COVERED_BY_OTHER_CONTROL
    waiver: null        # waiver ID for DEFERRED
    control: null       # control and detection evidence for COVERED_BY_OTHER_CONTROL
    structural_proof: null       # for N/A
    missing_observation: "<for UNKNOWN, what is missing and who can obtain it>"
```

- Give every required family of every risk item one cell.
- Write `state` only from evidence or a recorded approval. Write a proposed `N/A`, `DEFERRED` or `COVERED_BY_OTHER_CONTROL` in `proposed_state`, with its basis, until its approval is recorded.

## Waivers

```yaml
- id: W-2026-001
  applies_to: [R-001/browser_e2e]    # cells, or the bold label of a relaxed rule
  relaxes: "<the floor or rule relaxed>"
  reason: "<why>"
  compensating_control: "<control and its evidence>"
  accountable: "<accountable person>"
  signed_by: null       # the owner's name; null in a draft, and a draft has no effect
  signed_on: null       # YYYY-MM-DD
  expires_on: null      # YYYY-MM-DD; a date, never only a condition
  reopen_triggers: ["<event that ends the waiver early>"]
  trigger_sources: ["<where each trigger is observed, such as a release record>"]
  release_consequence:
    during_waiver: "<what a release may and may not do while the waiver holds>"
    after_expiry: "<release block or action required once the waiver expires or reopens>"
```

- A waiver takes effect only when every field except `reopen_triggers` and `trigger_sources` is filled and a Gate 3 record names it.
- You may draft a waiver with `signed_by` null. Never fill `signed_by`, `signed_on` or `expires_on` without the owner's recorded decision.
- In each entry check, end a waiver when its `expires_on` has passed or one of its reopen triggers has occurred, as its trigger source shows. Set its cells to `GAP` (taking precedence over any generic reopen trigger in `triggers.yaml`), and report the ended waiver and its `after_expiry` release consequence to the owner in your output.
- Extend a waiver only by a new waiver with a new signature; never edit a signed one.

## Reopen triggers

Register these triggers in `triggers.yaml`, each with the source where it is observed and the cells it covers:

```yaml
- id: TR-01
  event: escaped_defect   # new_boundary | escaped_defect | dependency_change | topology_change | new_supported_version | quarantine_over_limit
  source: "<incident record, dependency manifest, CI history or release record>"
  cells: [R-001/real_persistence_integration]
  last_checked: null    # YYYY-MM-DD
```

- Evaluate triggers at every **Entry check** and during pass 5. When a trigger fires on a cell that is not already `GAP` from an ended waiver, set that cell to `UNKNOWN`, and run passes 2 and 3 for it.
- When a defect escapes on a cell graded D3 or higher, run pass 2 again before more strengthening, because the risk model missed a failure mode.

## Gate records

```yaml
- id: G2-2026-001
  gate: 2                # 1 | 2 | 3 | 4
  decided_by: "<owner's name>"
  decided_on: 2026-01-15
  source: "<link to the decision, or its exact words>"
  approves:
    binding.yaml: "<sha256 digest when gate is 1>"
    capabilities.yaml: "<sha256 digest when gate is 1>"
    ledger.yaml: "<sha256 digest when gate is 2>"
    assessments/2026-01-15.md: "<sha256 digest when gate is 2>"
  rests_on: G1-2026-001  # the gate record this one depends on, or null
  scope: "<slice IDs, states, change, waiver ID, environment run or wave approved>"
  conditions: "<limits the owner set, or none>"
```

- Record a decision only with its source. A decision whose source you cannot quote or link is not recorded.
- Record in `approves` the SHA-256 digest of each file the decision approved, computed when the owner decided. Keep file digests internal to `approvals.yaml` and `ledger.yaml` for automated staleness checks; never display SHA-256 hashes in messages to the user or in `README.md`. When asking for a gate, refer to the files by name and point the owner to `README.md`.
- A record approves only the content and scope it names. A later change needs a new record.
