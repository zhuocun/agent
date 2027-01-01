# Review and evidence

**Reference files** in `SKILL.md` sets the read times. **Reviewer** there sets the reviewer's output and verdict handling. **Verification** sets the verification plan.

- [Reviewer handoff](#reviewer-handoff)
- [Verifiers](#verifiers)
- [Evidence reuse](#evidence-reuse)

## Reviewer handoff

**Reviewer input** — the handoff is exactly this:

- the exact brief the worker received and the worker's final artifact (diff for code; write-up for research), or, for a review, verification or audit of existing work with no worker brief, the current request and the exact artifact under review
- the surrounding files needed for context
- the applicable verification plan and raw-evidence references, with the provenance and scope **Evidence reuse** requires, plus failed or uncovered checks

Withhold the worker's intermediate reasoning, scratch work and chat. The reviewer may independently consult primary sources, inspect surrounding work and run checks.

**Grounding.** The reviewer inspects the artifact and applicable raw evidence under **Verification** in `SKILL.md` and **Evidence reuse** here. The reviewer checks research claims against primary sources, identifies missed risks and runs the required checks. Require external evidence wherever it exists and low confidence for any verdict without such grounding. Reviewers must not edit shared deliverables or the artifact under review, or author the fix.

## Verifiers

A verifier applies the reviewer's rules to a specific claim or behavior asserted by a worker, artifact or reviewer. For example, a verifier may reproduce a bug or check a cited source without judging the whole artifact.

## Evidence reuse

Reuse raw evidence only after checking its producer and provenance, input identity and scope, method and effective configuration, environment and dependencies, actual coverage, and freshness for the claim. Relevant inputs include code, data, fixtures, toolchains, services and source versions. Infer coverage from execution definitions and results, never check names. Determine freshness from relevant input changes and any time sensitivity. Required independent clean reproduction must actually run with the specified independence; worker logs or a different reviewer's opinion cannot replace it. Checks of distinct properties, including negative, mutation and equivalence checks, remain separate obligations unless their coverage is demonstrated.
