# Project Loop Map TEMPLATE

Status: inactive
Updated: YYYY-MM-DD
Updated by: none
Supervisor: none
Integrator: none
Project: none

## Authority

- Loop status authority: `LOOP-MAP.md`
- Decision authority: Supervisor
- Recording authority: Integrator

## Project Goal

No active Project.

## Loop Ordering

- None.

## Loops

| Complete | Loop ID | Title | Status | Depends On | Contract | Closure | Commit Required | Commit Authorized | Commit Result | Checkpoint |
|---|---|---|---|---|---|---|---|---|---|---|
| [ ] | LOOP-XXX | placeholder | planned | none | pending | pending | no | no | not-created | pending |

## Grouping Rationale

No active Loop grouping.

## Cross-Loop Dependencies

- None.

## Deferred Loops

- None.

## Cancelled Loops

- None.

## Completion Projection Rules

- `[ ]` means the Loop has not passed the Closure Barrier.
- `[x]` is permitted only when Loop status is `closed`.
- A closed Loop references Loop Closure and Checkpoint evidence plus an honest
  Commit result under the policy established by its Loop Contract.
- `accepted`, `committed`, `checkpointed`, `cancelled`, `blocked`, `failed`, and
  `budget-exhausted` MUST remain unchecked.
- A deferred Loop remains under `Deferred Loops`; deferral is not completion and
  MUST NOT produce `[x]`.
- Invalidated Closure evidence requires removing `[x]` and correcting Loop status.

## Project Acceptance Relationship

No active Project Acceptance.

Active-Map quick reference (keep this template inactive until copied into
`.looppilot/LOOP-MAP.md`):

```text
Allowed Document Status: inactive | active | partially-completed | blocked | completed | cancelled | budget-stopped
Allowed Loop Status: planned | contracted | executing | implemented | integrating | integrated | reviewing | reworking | accepted | committed | checkpointed | closed | blocked | failed | budget-exhausted | cancelled | replan-required
Commit Result values: <observed-sha> | not-created-not-authorized | not-created-not-required | not-applicable
Hard Rules:
- [x] ONLY when Loop Status is `closed` AND Closure + Checkpoint + honest Commit Result exist.
- Never mark [x] for `accepted`, `committed`, `checkpointed`, `deferred`, `blocked`, or `cancelled`.
- Only the Integrator records authorized Loop status transitions decided by the Supervisor.
```
