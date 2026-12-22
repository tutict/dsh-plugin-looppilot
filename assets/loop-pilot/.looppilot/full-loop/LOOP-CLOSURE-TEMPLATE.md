# Loop Closure TEMPLATE

Template Status: inactive

## Identity

- Loop ID: none
- Title: none
- Closure ID: none
- Supervisor: none
- Integrator: none
- Prepared: YYYY-MM-DD
- Closure Status: inactive

Allowed Closure Status values are `inactive`, `draft`, `ready-for-acceptance`,
`accepted`, `blocked`, and `superseded`.

## Objective Outcome

- None.

## Included Changes Delivered

- None.

## Excluded Changes Preserved

- None.

## Completed Tasks

- None.

## Integrated Boundary

- Integration Record: none
- Diff or artifact boundary: none
- Build result: not-run
- Integration test result: not-run
- Skipped verification: none

## Review Summary

- Review Schema Version: 2

### Spec Review

- Result: not-evaluated
- Reports: none
- Limitations: none

### Standards Review

- Result: not-evaluated
- Reports: none
- Limitations: none

### Implementation Quality Review

- Result: not-evaluated
- Reports: none
- Evidence: none
- Applicability evidence: none
- Limitations: none

### Verification & Evidence Review

- Result: not-evaluated
- Reports: none
- Evidence: none
- Applicability evidence: none
- Limitations: none

### Conditional Reviews

- None.

## Lifecycle Consistency

- Assertion snapshot: none
- Deterministic validation: `python scripts/validate.py`
- Semantic projection review: not-evaluated
- Open consistency findings: none
- Snapshot Git boundary: none

| Assertion | Authority | Projection | Expected | Observed | Consistent |
|---|---|---|---|---|---|
| None | none | authoritative-only | none | none | no |

This finite snapshot covers current Closure facts and material declared projections.
Use one row for each distinct Assertion/Projection pair, retaining one
canonical authority and checking every copied value. Repeating a pair is
invalid. Projection paths are relative to `.looppilot/`; Authority cells use
canonical labels, including `INTEGRATION-RECORD.md` and `REVIEW-REPORT.md`,
with links to the actual owning reports nearby.
For an operator-mediated comparison, record its actual public
`python scripts/validate.py` route without authorizing another native command.
It is an existing Closure check, not a new Barrier, Ledger, status, or acceptance
layer. Exact values are deterministic; semantic contradictions remain Reviewer
judgment.

Required active-Closure snapshot checklist (format reference; keep this template
inactive until copied into an active Loop):

```text
Required Assertions (cover every applicable key; omit only when no active rows exist):
- Project.status                  | Authority: PROJECT.md            | Source: `Status:` line in `.looppilot/PROJECT.md`
- Loop[LOOP-NNN].status           | Authority: LOOP-MAP.md           | Source: `Status` cell in `## Loops` table
- Task[TASK-NNN].status           | Authority: TASK-LEDGER.md        | Source: `Status` cell in `## Task Summary` (every non-None task)
- Task[TASK-NNN].owner            | Authority: TASK-LEDGER.md        | Source: `Worker` cell in `## Task Summary` (every non-None task)
- Task[TASK-NNN].revision         | Authority: TASK-LEDGER.md        | Source: `Revision` cell in `## Task Summary` (every non-None task)
- Finding[FINDING-NNN].status     | Authority: FINDING-LEDGER.md     | Source: `Status` cell in `## Finding Summary` (every non-None finding)
- Finding[FINDING-NNN].severity   | Authority: FINDING-LEDGER.md     | Source: `Severity` cell in `## Finding Summary` (every non-None finding)
- Git.current_boundary            | Authority: Git                   | Source: 40-char current HEAD or ancestor commit SHA
- Integration.decision            | Authority: INTEGRATION-RECORD.md | Source: `- Barrier result:` (or `- Status:`) in latest `integration/*.md`
- Review.Spec                     | Authority: REVIEW-REPORT.md      | Source: `- Decision:` under `## Spec Review Contribution`
- Review.Standards                | Authority: REVIEW-REPORT.md      | Source: `- Decision:` under `## Standards Review Contribution`
- Review.ImplementationQuality    | Authority: REVIEW-REPORT.md      | Source: `- Decision:` under `## Implementation Quality Review Contribution`
- Review.VerificationEvidence     | Authority: REVIEW-REPORT.md      | Source: `- Decision:` under `## Verification & Evidence Review Contribution`
- Closure.decision                | Authority: LOOP-CLOSURE.md       | Source: `- Decision:` under `## Closure Decision`
- Checkpoint.current_boundary     | Authority: CHECKPOINT.md         | Source: `- Verified HEAD:` in root `CHECKPOINT.md`
- Checkpoint.next_action          | Authority: CHECKPOINT.md         | Source: `- Resume action:` in root `CHECKPOINT.md`

Projection & Synchronization Rules:
1. Use literal `authoritative-only` in `Projection` whenever NO non-authority `.md` file
   under `.looppilot/` declares that assertion inside a `## Lifecycle Projections` table.
   Never put `LOOP-CLOSURE.md`, `LOOP-MAP.md`, or a file without `## Lifecycle Projections`
   in the `Projection` cell.
2. Put a `.looppilot/`-relative path (such as `HANDOFF.md`) ONLY when that file has a
   `## Lifecycle Projections` table declaring that assertion. Synchronize every declared
   projection's `Value` with authority BEFORE Closure and ensure `Observed` matches it.
3. Keep `scripts/validate.py` inside `- Deterministic validation:`.
4. All non-`superseded` Review Reports supplying an axis decision must agree on one value.
5. Recorded Git boundaries accept current HEAD or any ancestor commit SHA: record the
   committed code/integration SHA once, synchronize `HANDOFF.md`, `CHECKPOINT.md`, and
   `LOOP-CLOSURE.md` before the Closure commit, and avoid self-referential HEAD churn.
6. Run final required verification at the final stable HEAD; if any closure check fails,
   read the full error/traceback output before reporting the cause.
```

## Finding Disposition

| Finding | Severity | Final Status | Decision | Evidence |
|---|---|---|---|---|
| None | none | none | none | none |

## Acceptance

### Functional Acceptance

- [ ] None.

### Engineering Acceptance

- [ ] None.

### Delivery Acceptance

- [ ] None.

## Barrier Summary

- Contract Barrier: not-evaluated
- Implementation Barrier: not-evaluated
- Integration Barrier: not-evaluated
- Review Barrier: not-evaluated
- Closure Barrier: not-evaluated

## Residual Risks

- None.

## Deferred Work

- None.

## Commit Result

- Commit required: no
- Commit authorized: no
- Commit result: not-created-not-required
- Commit reference: none
- Push authorized: no
- Push result: not-pushed-not-authorized

## Checkpoint Relationship

- Checkpoint required: no
- Checkpoint status: not-created-not-required
- Checkpoint reference: none
- Recovery readiness: no

## Next Loop Inputs

- None.

## Workspace State

- Working tree: not-inspected
- Temporary files: not-inspected
- Uncommitted changes: not-inspected
- Recovery notes: none

## Closure Decision

- Decision: not-evaluated
- Decision by: none
- Decision evidence: none

## Honesty Boundary

This Closure must disclose unresolved Findings and skipped verification. It must
not claim recovery readiness without a valid `CHECKPOINT.md`, claim a Commit that
was not created or authorized, or hide unresolved Findings. `accepted` is only a
Closure decision; it does not set Loop status to `closed` or produce `[x]`.
`LOOP-MAP.md` remains the only authoritative Loop status source and may record
`closed` only after the Closure Barrier passes.
