# dsh-plugin-looppilot

English | [简体中文](README.zh-CN.md)

> **If this plugin helps your project, referrals and job opportunities are very welcome — feel free to reach out! / 如果对你的项目有帮助，欢迎介绍我工作！**

**Official DeepSeek Harness (`dsh`) plugin bundle for [LoopPilot](https://github.com/tutict/LoopPilot).**

Brings LoopPilot's pure 77-file runtime protocol into DeepSeek Harness via Cordis (`ctx.skills`) **plus** four optional, hot-configurable Cordis advisory runtime guardrails wired into the agent lifecycle and tool pipeline.

- **Zero build step:** shipped as pure ESM JavaScript (no TypeScript `prepare` build script required when installed from GitHub with `pnpm >= 10`).
- **Single source of truth:** bundles the exact 77 pure-runtime files synced from upstream `tutict/LoopPilot` (`assets/loop-pilot/upstream-pin.json`), keeping tests, evaluation corpora, and historical repo docs out of installs.
- **Native DSH integration:** reuses DSH's own `ctx.skills`, `ctx.tools`, `ctx.systemPrompt`, `ctx.approval`, and `ctx.goals` — never introduces a competing planner or background daemon.

## Install into DeepSeek Harness

### Via `dsh plugin add` (recommended)

```sh
# From npm (recommended)
dsh plugin --profile default add dsh-plugin-looppilot

# Or directly from GitHub (zero build approval needed)
dsh plugin --profile default add github:tutict/dsh-plugin-looppilot
```

### Via local `--patch` overlay (for development / testing)

```yaml
# looppilot.patch.yml
- insert:
    - id: looppilot
      name: '/absolute/path/to/dsh-plugin-looppilot/src/index.js'
```

```sh
dsh --profile demo --patch ./looppilot.patch.yml --dump-config
```

## What It Provides

### 1. Bundled LoopPilot Skill (`ctx.skills`)
- Registers `loop-pilot` (`modelInvocable: true`, `userInvocable: true`) and optional `/lp` alias (`userInvocable: true`) at `BUNDLED_SKILL_RANK` (`600`).
- Exposes all 77 pure-runtime files via `resourceBase` so DSH loads `docs/protocol-constitution.md`, `docs/host-capabilities.md`, `docs/mode-selection-and-escalation.md`, `docs/diagnosis-and-verification-methods.md`, `docs/architecture-evolution-and-anti-decay.md`, `docs/full-loop-quickstart.md`, `.looppilot/ADR-TEMPLATE.md`, and `examples/full-loop-walkthrough.md` on demand.

### 2. Optional Cordis Advisory Runtime Guardrails

Setting `enabled: false` disables both the bundled SkillProvider and all four runtime guardrails.

| Guard | Cordis Hook | Behavior | Default |
| --- | --- | --- | --- |
| **Repeat-Failure Circuit Breaker** | `tools/result` + `tools/pre-execute` + `ctx.systemPrompt` | Tracks consecutive identical failing tool calls per signature (including non-zero shell exits; ignores infra/abort errors; retains counts across unrelated read-only calls and clears on same-signature pass or material workspace edits); injects root-cause diagnosis notice at threshold (and blocks unchanged repeats in `strict` mode) | `repeatFailureMode: 'nudge'`, `repeatFailureThreshold: 2` |
| **Verification-Before-Stop** | `tools/result` + `agent/turn-stopping` | Tracks file mutations (`write`/`edit`/`apply_patch`/`str_replace_editor` non-`view`/mutating shell commands) and passing verification commands via shell tokenization (never counting failed checks, background jobs, or quoted strings like `echo "npm test"` as verified); steers once before turn close if unverified (capped at 1 nudge/turn) | `stopEvidenceMode: 'nudge'` |
| **High-Risk Shell Authority** | `tools/pre-execute` -> `ctx.approval` | Escalates outward/irreversible shell commands (`git push`, `git reset --hard`, `git clean -f`, `gh release create`, `npm/pnpm publish`) to DSH's native approval prompt without falsely flagging quoted text | `highRiskShellGuard: 'ask'` |
| **Native Goal Budget Bridge** | `ctx.goals.get(agent)` + `agent/inbox/claimed` + `session/event` + `ctx.systemPrompt` | Reads live Goal round progress (including resumed sessions) and warns when an active DSH Goal approaches `maxGoalRounds` to prepare an honest `Budget Stop` and root `CHECKPOINT.md` | `goalBudgetBridge: true`, `budgetWarningRemaining: 2` |

> **Scope & Limitations:** This plugin is a **bundled protocol distributor + advisory runtime guardrail layer**, not a full semantic enforcement engine. Tool-lifecycle hooks can catch unchanged failure loops, missing/failing checks after edits, unapproved high-risk shell commands, and approaching Goal round caps, but they cannot semantically verify whether test assertions cover every acceptance criterion or whether the final report includes all protocol sections — those still rely on the model following the bundled LoopPilot protocol.

## Upstream Sync & Testing

```sh
# Sync the 77 pure-runtime files from a pinned LoopPilot release tag
node scripts/sync-upstream.mjs --repo ../LoopPilot --ref v1.4.1

# Run zero-dependency Node unit tests
npm test
```

## Compatibility Note

DeepSeek Harness is in developer preview (`0.3.x`, Node `>=22`). Verified locally against `@deepseek-ai/dsh@0.3.0-rc.4` contracts (including `dsh-session` `checkSessionLog()` validation for `stop-evidence` steered `UserMessage`s using producer source kind `'looppilot-stop-evidence'`, and live `ctx.goals.get(agent)` projection reads).

> **Note on `@deepseek-ai/dsh-repeat-tool-reminder`:** `dsh-base` (`0.3.0-rc.4`) includes `@deepseek-ai/dsh-repeat-tool-reminder` (advisory reminders on 3/5/8 identical calls). LoopPilot's `repeat-failure` guard tracks consecutive *failing* calls (default threshold `2`) and adds optional hard-blocking in `strict` mode. If you prefer to avoid overlapping reminders, set `repeatFailureMode: 'strict'` (for hard-blocking unchanged failing repeats) or `repeatFailureMode: 'off'` (to rely solely on DSH's built-in reminder).

## License

[MIT](LICENSE).
