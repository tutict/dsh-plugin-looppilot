# Finding Ledger TEMPLATE

Loop ID: none
Status: inactive
Updated: YYYY-MM-DD
Updated by: none
Integrator: none

## Authority

- Finding status authority: `FINDING-LEDGER.md`
- Triage and disposition authority: Supervisor
- Recording authority: Integrator
- Integrator may accept risk: no
- Integrator may lower severity: no

## Finding Summary

| Finding ID | Category | Severity | Status | Reviewer | Affected Task | Rework Task | Decision | Verification | Duplicate Of |
|---|---|---|---|---|---|---|---|---|---|
| None | None | suggestion | open | none | none | none | pending | pending | none |

## Severity Summary

- Blocker: 0
- Major: 0
- Minor: 0
- Suggestion: 0

## Open Blockers

- None.

## Accepted Risks

- None.

## Deferred Findings

- None.

## Duplicate Relationships

- None.

## Review Barrier Status

- Not evaluated.

## Closure Barrier Relationship

- Closure ready: no
- Unresolved `blocker` count MUST be zero before Loop Closure.
- Each `major` MUST be closed, deferred, risk-accepted, or linked to an explicit
  Supervisor decision.

## Ledger Notes

- Detailed Finding files do not own authoritative Finding status.
- Review Reports preserve Reviewer judgment; the Integrator records but does not
  change severity, close Findings, or accept risk.

Active-Ledger quick reference (keep this template inactive until copied into
`loops/LOOP-NNN/FINDING-LEDGER.md`):

```text
Allowed Severity: blocker | major | minor | suggestion
Allowed Status: open | triaged | assigned | in-rework | ready-for-review | verified | closed | deferred | risk-accepted | rejected | duplicate | reopened
Normal Path: open -> triaged -> assigned -> in-rework -> ready-for-review -> verified -> closed
Hard Rules:
- Workers NEVER close their own Finding; Reviewer reverification must precede `closed`.
- Integrator NEVER lowers severity or accepts risk; Supervisor owns risk disposition.
- Closure requires 0 open `blocker` findings and explicit disposition for every `major`.
```
