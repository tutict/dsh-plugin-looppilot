# Loop Contract TEMPLATE

## Identity

- Loop ID: none
- Contract Status: inactive
- Loop status source: `LOOP-MAP.md`
- Title: none
- Parent Project: none
- Supervisor: none
- Integrator: none
- Created: YYYY-MM-DD
- Updated: YYYY-MM-DD

## Objective

No active objective.

## User and System Outcomes

- None.

## Included Changes

- None.

## Excluded Changes

- None.

## Grouping Rationale

No active grouping.

## Mode Decision Context

- Candidate mode: Full Loop
- Why Full Loop: none
- Rejected Lightweight rationale: none
- Expected protocol cost: none
- Artifact Budget target or explanation: none
- Mode evidence and hard triggers: none
- Product Risk and required review depth: none
- Coordination Necessity: none
- Why multiple Workers are required: none
- Supervisor decision: none
- Integrator record: none
- Active specialist Reviewers: none
- Recovery implications: none
- Lifecycle authority references: Project, Map, current Ledgers, and Checkpoint

The Full Loop Contract Barrier is evaluated before implementation. These fields
record a Supervisor decision; they do not add a mode status, acceptance layer, or
authority to the template.

## Coordination Necessity

- Work ownership boundaries: none
- Independent Delivery value: none
- Integration dependency: none
- Dedicated Integration Record required: none
- Active recovery required: none
- Formal Rework likely: none
- Fallback Worker: none
- Worker failure budget: none
- Ownership-collapse condition: none

## Engineering Context References

- Project context: none
- Research briefs: none
- Architecture decisions: none

## Business Rules and Invariants

- None.

## Engineering Concern Matrix

| Concern | Impact | Required Work | Reviewer |
|---|---|---|---|
| Users | none | none | none |
| Business Rules | none | none | none |
| Data | none | none | none |
| Concurrency | none | none | none |
| Permissions | none | none | none |
| Security | none | none | none |
| Logging | none | none | none |
| Monitoring | none | none | none |
| Rollback | none | none | none |
| Gray Release | none | none | none |
| Operations | none | none | none |
| Version Evolution | none | none | none |
| Team Collaboration | none | none | none |

## Architecture Profile

- OOP: none
- Dependency Injection: none
- Domain Modeling: none
- Frontend Architecture: none
- Performance Strategy: none
- Rejected Patterns: none

## Task DAG

| Task ID | Outcome | Depends On | Contract |
|---|---|---|---|
| None | None | none | none |

## Worker Plan

- None.

## Reviewer Matrix

### Mandatory Axes

- Spec Review
- Standards Review
- Implementation Quality Review
- Verification & Evidence Review

### Conditional Reviewers

- None.

## Integration Strategy

- Branch or worktree: none
- Merge order: none
- File ownership: none
- Conflict ownership: none
- Shared files: none
- Integration task: none

## Acceptance Criteria

### Functional Acceptance

- [ ] None.

### Engineering Acceptance

- [ ] None.

### Delivery Acceptance

- [ ] None.

## Barriers

### Contract Barrier

- [ ] None.

### Implementation Barrier

- [ ] None.

### Integration Barrier

- [ ] None.

### Review Barrier

- [ ] None.

### Closure Barrier

- [ ] None.

## Budget

- Context budget: none
- Revision budget: none
- Maximum active Workers: none
- Maximum concurrent conflict groups: none
- Stop conditions: none
- Budget-stop persistence requirements: none

## Authority

- Modify: no
- Delete: no
- Commit required: no
- Commit authorized: no
- Push authorized: no
- Release authorized: no
- Deploy authorized: no

This template grants no authority. Commit, push, release, and deployment remain
separate current permissions.

## Risks and Open Decisions

- None.

Active-Contract pre-flight reference (keep this template inactive until copied
into an active Loop):

```text
Allowed Contract Status: inactive | draft | ready | approved | superseded
Authoritative ownership: LOOP-CONTRACT defines scope & DAG; NEVER owns Loop status (see LOOP-MAP.md).
Critical-path & Surgical-Team Checklist (before parallel fan-out):
1. Stabilize and verify shared interfaces, schemas, and governing ADRs (project ADR dir / docs/adr/) first.
2. Answer Brooks's Law 3 questions: highest downstream unblocker? real bottleneck (impl/review/integration)? handoff/conflict cost?
3. Keep one accountable Worker on any tightly coupled core; record exact file ownership in Integration Strategy.
4. Plan one minimal end-to-end flow ("walking skeleton") early inside existing Barriers as stage evidence.
5. Cite the same governing interfaces and ADR paths across Loop Contract, Task Contracts, and Reviewer scopes.
```
