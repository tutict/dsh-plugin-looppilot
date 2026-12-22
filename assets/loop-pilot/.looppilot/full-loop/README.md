# Full Loop Mode Templates

## Purpose

This directory contains static protocol templates for Full Loop Mode. It represents
how a Project can be divided into independently acceptable Loops and how Loop, Task,
and Finding status can have one authority. It does not run a workflow, create an
active Project, or prove host compatibility.

## When to Use

Use Full Loop Mode after the Supervisor evaluates the evidence-backed Mode Gate.
Hard triggers include cross-language or cross-runtime contracts, security or
network trust, sensitive data, transactions or partial success, multiple Workers
with real parallel value, specialist Review, formal Finding and rework, or active
Checkpoint recovery. A hard trigger is a tendency, not an automatic runtime.

## When Not to Use

Do not use these templates for a one-line edit, a small single-file change,
low-risk work that can finish in one context, or any task where protocol cost is
greater than delivery and recovery value. Such work remains in Lightweight Mode.
One to four changed product files is supporting evidence only. The default
Lightweight Artifact Budget is a provisional target of four to seven protocol or
experiment artifacts; excess requires explanation and reassessment, not an
automatic state change.

See [mode selection and escalation](../../docs/mode-selection-and-escalation.md)
and [protocol load profiles](../../docs/protocol-load-profiles.md).

## Template Versus Instance

Files named `*-TEMPLATE.md` are inactive protocol templates. A real Full Loop
Project copies them into the authoritative instance names defined below. A template
MUST NOT be treated as active state, and placeholder identifiers MUST NOT be treated
as real Projects, Loops, Tasks, Findings, evidence, or authority.

These phases do not create `PROJECT.md`, `LOOP-MAP.md`, `CHECKPOINT.md`, a
`.looppilot/loops/` directory, or a fictional `LOOP-001`.

## Authoritative State Sources

| State | Authority |
|---|---|
| Project scope and engineering context | `PROJECT.md` |
| Loop list and Loop status | `LOOP-MAP.md` |
| Task status, owner, and revision within a Loop | `TASK-LEDGER.md` |
| Finding status and severity within a Loop | `FINDING-LEDGER.md` |
| Current recovery entry point | `CHECKPOINT.md` |

`LOOP-MAP.md` MUST be the only authoritative source of Loop status.
`TASK-LEDGER.md` MUST be the only authoritative source of Task status within a Full Loop.
`FINDING-LEDGER.md` MUST be the only authoritative source of Finding status within a Full Loop.
`CHECKPOINT.md` MUST be the only authoritative recovery entry point.

Detailed contracts, deliveries, reviews, and findings MUST NOT independently
redefine authoritative status. They store content, evidence, rationale,
deliverables, and review conclusions. A Checklist MAY guide procedure but MUST NOT override an authoritative Ledger.
Supporting artifacts SHOULD reference lifecycle facts. A necessary copy is a
derived projection that identifies its authority and observed Git boundary.
Follow the [projection format](../../docs/lifecycle-authority-and-derived-projections.md#projection-format)
when writing the Authority cell in a supporting file.

The responsible role supplies the decision or evidence for a transition. The
Integrator records that transition in the authoritative source. Observable Git,
file, build, test, and tool state overrides stale Markdown, and conflicts MUST be
corrected instead of silently reconciled.

## Template Set

- [Loop Map](LOOP-MAP-TEMPLATE.md) projects Project-level Loop ordering and status.
- [Loop Contract](LOOP-CONTRACT-TEMPLATE.md) defines one Loop's stable delivery contract.
- [Task Ledger](TASK-LEDGER-TEMPLATE.md) owns Task status within one Full Loop.
- [Finding Ledger](FINDING-LEDGER-TEMPLATE.md) owns Finding status within one Full Loop.
- [Worker Delivery](WORKER-DELIVERY-TEMPLATE.md) reports Task-scoped output and evidence.
- [Integration Record](INTEGRATION-RECORD-TEMPLATE.md) records selected Deliveries,
  conflicts, and integration facts.
- [Review Report](REVIEW-REPORT-TEMPLATE.md) records Reviewer judgment and limitations.
- [Finding Detail](FINDING-TEMPLATE.md) records evidence and required outcome.
- [Rework Task](REWORK-TASK-TEMPLATE.md) scopes correction without expanding authority.
- [Loop Closure](LOOP-CLOSURE-TEMPLATE.md) summarizes acceptance and closure evidence.
- [Checkpoint](CHECKPOINT-TEMPLATE.md) is the inactive template for the single
  authoritative recovery entry and one exact Resume Point.
- [Context Compaction Manifest](CONTEXT-COMPACTION-TEMPLATE.md) selects minimal
  Must Load, on-demand, and default-excluded context without owning status.
- [Resume Validation Report](RESUME-VALIDATION-TEMPLATE.md) records comparison of
  a Checkpoint with current instructions, Git, Ledgers, artifacts, capabilities,
  and permissions before work resumes.
- [Cross-Loop Validation](CROSS-LOOP-VALIDATION-TEMPLATE.md) records integrated
  behavior across closed mandatory Loops.
- [Project Acceptance](PROJECT-ACCEPTANCE-TEMPLATE.md) maps user goals to outcomes,
  evidence, dual review, three-layer acceptance, and Finding disposition.
- [Release Readiness](RELEASE-READINESS-TEMPLATE.md) records release preparation
  and independent authority without executing a release.
- [Final Delivery Report](FINAL-DELIVERY-REPORT-TEMPLATE.md) gives recipients a
  concise, honest Project outcome and recovery summary.

The static relationship is:

```text
LOOP-CONTRACT
    -> TASK-LEDGER + Task Contracts
    -> WORKER DELIVERIES
    -> INTEGRATION RECORD
    -> REVIEW REPORTS
    -> FINDING DETAILS + FINDING LEDGER
    -> REWORK TASKS
    -> REVERIFICATION
    -> LOOP CLOSURE
    -> LOOP-MAP closed projection
```

Task-level Readiness permits a Delivery to enter integration; it is not Loop-level
Review. Worker self-report does not satisfy Integration, and integrated status does
not satisfy Review. All applicable Spec, Standards, Implementation Quality, and
Verification & Evidence axes must pass; conditional professional Reviewers
contribute where the Matrix requires them, and Reviewer reverification precedes
Finding closure.

Security, Data, Compatibility, Operations, and Accessibility Reviewers are
loaded only when the Contract identifies their risk. An Execution Infrastructure
Incident may be cited as evidence but does not automatically create a Product or
Protocol Finding.

These files remain static protocol templates. They do not create Agents, update
status, integrate branches, commit, or recover context. The detailed
[Phase 3 protocol](../../docs/full-loop-delivery-review-and-closure.md) defines the
delivery-to-closure relationships and their static validation boundary.

The Phase 4 recovery relationship is:

```text
Loop planning and execution artifacts
        -> Authoritative Map and Ledgers
        -> Checkpoint creation
        -> Context Compaction Manifest
        -> Budget Stop
        -> Resume Validation
        -> Corrected state
        -> Exact Resume Point
```

`CHECKPOINT.md` remains the only Recovery authority. The Manifest only explains
context selection and the Resume Report only records validation evidence. None of
these templates reads tokens, compacts a model, starts a session, changes status,
resets Git, transfers an Agent, or executes recovery. See the
[Phase 4 recovery protocol](../../docs/full-loop-checkpoint-and-context-recovery.md).

The Phase 5 Project relationship is:

```text
Closed mandatory Loops
        -> Cross-Loop Validation
        -> Project four-axis Review
        -> Project Findings routed to remediation Loops
        -> Functional + Engineering + Delivery Acceptance
        -> Release Readiness
        -> Final Checkpoint
        -> Final Delivery Report
        -> authorized PROJECT.md status projection
```

This static protocol does not run validation, mutate Project status, create a
remediation Loop, release, deploy, or send a report. `PROJECT.md` remains the only
Project status authority and `CHECKPOINT.md` the only Recovery authority. See the
[Phase 5 protocol](../../docs/project-closure-and-final-delivery.md).
