/**
 * LoopPilot Guard 2 — Verification-Before-Stop Guard.
 *
 * Enforces LoopPilot's Verification invariant: if code or files were mutated
 * during the current turn without any observed verification/check command,
 * nudge the agent once at `agent/turn-stopping` before the turn closes so it
 * either runs a falsifying check or reports `Partially Completed` with exact gaps.
 *
 * Bounded to at most one nudge per turn to guarantee zero infinite loops.
 */
import { randomUUID } from 'node:crypto'
import { readConfigValue } from '../skill-provider.js'
import { isFailedToolResult } from './repeat-failure.js'

export const STOP_EVIDENCE_SOURCE_KIND = 'looppilot-stop-evidence'

const STOP_EVIDENCE_SUMMARY = 'Verification check requested before closing turn'
const STOP_EVIDENCE_TEXT =
  '[LoopPilot Verification Guard] Files were modified since the last observed verification check. ' +
  'Before closing this turn, either run a falsifying check on the final bytes (tests, build, lint, or diff check) ' +
  'or stop honestly as Partially Completed / Blocked and disclose the exact verification gap.'

const MUTATING_TOOL_RE = /^(?:write|edit|patch|fs_write|fs_edit|file_write|file_edit|create_file|apply_patch|multi_edit)$/i
const SHELL_TOOL_RE = /^(?:bash|shell|pwsh|powershell|terminal|exec|run_command|command)$/i
const VERIFY_CMD_RE = /\b(?:unittest|pytest|vitest|jest|mocha|ava|tap|cargo\s+(?:test|check|clippy|build)|go\s+(?:test|vet|build)|npm\s+(?:test|run\s+(?:test|lint|build|check|typecheck))|pnpm\s+(?:test|run\s+(?:test|lint|build|check|typecheck))|yarn\s+(?:test|lint|build|check)|mvn\s+(?:test|verify|compile)|gradle\s+(?:test|check|build)|tsc\b|mypy\b|pyright\b|ruff\b|eslint\b|oxlint\b|flake8\b|validate\.py|git\s+diff\s+--check)\b/i

let dshCreateUserMessage = null
void import('@deepseek-ai/dsh-llm')
  .then((mod) => {
    if (typeof mod?.createUserMessage === 'function') {
      dshCreateUserMessage = mod.createUserMessage
    }
  })
  .catch(() => {})

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value
  for (const child of Object.values(value)) {
    deepFreeze(child)
  }
  return Object.freeze(value)
}

/**
 * Create an immutable DSH-compliant `UserMessage` for the stop-evidence nudge.
 * Uses `@deepseek-ai/dsh-llm`'s `createUserMessage()` when installed in the host
 * runtime, falling back to an identical frozen plain-JSON `UserMessage` shape
 * for zero-dependency execution and tests.
 */
export function createStopEvidenceMessage() {
  const input = {
    content: [
      {
        type: 'text',
        text: STOP_EVIDENCE_TEXT,
      },
    ],
    source: {
      kind: STOP_EVIDENCE_SOURCE_KIND,
      form: 'notice',
      summary: STOP_EVIDENCE_SUMMARY,
    },
  }
  if (dshCreateUserMessage) {
    return dshCreateUserMessage(input)
  }
  return deepFreeze(
    structuredClone({
      ...input,
      id: randomUUID(),
      role: 'user',
    }),
  )
}

function extractCommandString(args) {
  if (!args) return ''
  if (typeof args === 'string') return args
  if (typeof args === 'object') {
    for (const key of ['command', 'cmd', 'script', 'input']) {
      if (typeof args[key] === 'string') return args[key]
    }
  }
  return ''
}

export function isMutatingTool(exec) {
  return MUTATING_TOOL_RE.test(String(exec?.name ?? ''))
}

export function isVerificationCall(exec) {
  const toolName = String(exec?.name ?? '')
  if (!SHELL_TOOL_RE.test(toolName)) return false
  const cmd = extractCommandString(exec?.arguments)
  return VERIFY_CMD_RE.test(cmd)
}

/**
 * Register the stop-evidence guard on `ctx`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerStopEvidenceGuard(ctx, config = {}) {
  if (typeof ctx.on !== 'function') return () => {}

  /** @type {Map<string, { mutated: boolean, verified: boolean, nudgedTurn: number | null }>} */
  const turnState = new Map()
  const disposers = []

  const getState = (agentId) => {
    let s = turnState.get(agentId)
    if (!s) {
      s = { mutated: false, verified: false, nudgedTurn: null }
      turnState.set(agentId, s)
    }
    return s
  }

  const offResult = ctx.on('tools/result', (exec, result) => {
    const mode = readConfigValue(config.stopEvidenceMode, 'nudge')
    if (mode === 'off') return
    const agentId = String(exec?.agent?.id ?? 'default')
    const state = getState(agentId)

    if (!isFailedToolResult(result) && isMutatingTool(exec)) {
      state.mutated = true
      // Late edit invalidates earlier checks on prior bytes
      state.verified = false
    } else if (isVerificationCall(exec)) {
      state.verified = true
    }
  })
  if (typeof offResult === 'function') disposers.push(offResult)

  const offStopping = ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    const mode = readConfigValue(config.stopEvidenceMode, 'nudge')
    if (mode === 'off') return
    const agentId = String(agent?.id ?? 'default')
    const state = getState(agentId)

    const needsNudge = state.mutated && !state.verified && state.nudgedTurn !== turn
    if (needsNudge && agent && typeof agent.steer === 'function') {
      state.nudgedTurn = turn
      agent.steer(createStopEvidenceMessage())
      return
    }

    // Turn is closing cleanly; reset per-turn tracking for the next user turn
    turnState.delete(agentId)
  })
  if (typeof offStopping === 'function') disposers.push(offStopping)

  const offDisposed = ctx.on('agent/disposed', (payload) => {
    turnState.delete(String(payload?.agent?.id ?? 'default'))
  })
  if (typeof offDisposed === 'function') disposers.push(offDisposed)

  return () => {
    turnState.clear()
    for (const d of disposers.reverse()) d()
  }
}
