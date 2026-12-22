# ADR-NNN: Short Human-Readable Decision Title

Template Status: inactive
Updated: YYYY-MM-DD

- Status: proposed | accepted | superseded-by-ADR-NNN
- Date: YYYY-MM-DD
- Decision Scope: Affected modules, contracts, or system boundary
- Triggered By: Core contract change | Observed decay signal | Cross-module boundary
- Supersedes: None | ADR-NNN

> Copy this template into the target project's existing ADR directory (or
> `docs/adr/ADR-NNN-<short-slug>.md` when none exists) only for structural
> decisions that cross the Global-Optimum Gate. Keep this repository template
> inactive.

## Executive Summary

Write 2–3 plain-language sentences that a human owner or tech lead can scan in
30 seconds: what architectural choice was made, what problem or decay it
addresses, and how it steers future iterations.

## Context & Observed Signal

- **Business / engineering problem:** Concise description of the governing goal
  and invariants.
- **Observed architectural signal or decay evidence:** Exact `file:line`,
  dependency path, or multi-iteration trend (for example: change spread,
  duplicated authority, dependency cycle, stacked workaround, or concept drift).

## Options Compared

| Option | Approach Summary | Long-Term Architecture & Decay Impact | Change / Migration Cost | Reversibility |
| --- | --- | --- | --- | --- |
| **Option A (Local Patch)** | Smallest immediate change | What coupling, duplication, or decay remains or grows | Low / Medium / High | Easy / Moderate / Hard |
| **Option B (Global Optimum)** | Structural consolidation or boundary fix | How authority, cohesion, or dependency direction improves | Low / Medium / High | Easy / Moderate / Hard |
| **Option C (Optional)** | Alternative structural path if relevant | Key architectural impact | Low / Medium / High | Easy / Moderate / Hard |

## Decision & Rationale

State the chosen option clearly and explain why it is the best global tradeoff
under current constraints and authority. Name the concrete tradeoffs accepted.

## Consequences & Deferred Consolidation

- **Implemented now:** Exact modules, contracts, or boundaries updated in this
  iteration.
- **Deferred out-of-scope consolidation (if any):** If authorization or staged
  scope prevented adopting the full global optimum today, name the exact
  structural follow-up recommended for the next iteration.
- **Preserved controls:** Security, data integrity, compatibility, concurrency,
  or accessibility invariants kept intact.

## Verification & Revisit Trigger

- **Observed verification:** Commands, tests, or checks confirming behavioral
  contracts remain intact (never claim unexecuted checks).
- **Revisit / supersede trigger:** Concrete evidence, scale threshold, or new
  requirement that should reopen this decision.
