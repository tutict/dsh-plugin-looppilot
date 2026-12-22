/**
 * LoopPilot Guard 2 — Verification-Before-Stop Guard.
 *
 * Enforces LoopPilot's Verification invariant: if code or files were mutated
 * during the current turn without a subsequent *passing* verification/check
 * command, nudge the agent once at `agent/turn-stopping` before the turn closes
 * so it either runs a falsifying check or reports `Partially Completed` with
 * exact gaps.
 *
 * Bounded to at most one nudge per turn to guarantee zero infinite loops.
 */
import { randomUUID } from 'node:crypto'
import { isPluginEnabled, readConfigValue } from '../skill-provider.js'
import { isFailedToolResult, isIncompleteToolResult } from './repeat-failure.js'
import {
  SHELL_TOOL_RE,
  analyzeShellCommand,
  extractShellCommand,
  isMutatingTool,
} from './shell-analysis.js'

export { isMutatingTool }

export const STOP_EVIDENCE_SOURCE_KIND = 'looppilot-stop-evidence'

const STOP_EVIDENCE_SUMMARY = 'Verification check requested before closing turn'
const STOP_EVIDENCE_FAILED_SUMMARY = 'Latest verification check failed before closing turn'
const STOP_EVIDENCE_TEXT =
  '[LoopPilot Verification Guard] Files were modified since the last observed passing verification check. ' +
  'Before closing this turn, either run a falsifying check on the final bytes (tests, build, lint, or diff check) ' +
  'or stop honestly as Partially Completed / Blocked and disclose the exact verification gap.'
const STOP_EVIDENCE_FAILED_TEXT =
  '[LoopPilot Verification Guard] Files were modified and the latest observed verification check failed. ' +
  'Before closing this turn, fix the failure and re-run a passing check on the final bytes, ' +
  'or stop honestly as Partially Completed / Blocked and report the failing check verbatim.'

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
 * @param {{ verificationFailed?: boolean }} [options]
 */
export function createStopEvidenceMessage(options = {}) {
  const failed = Boolean(options?.verificationFailed)
  const input = {
    content: [
      {
        type: 'text',
        text: failed ? STOP_EVIDENCE_FAILED_TEXT : STOP_EVIDENCE_TEXT,
      },
    ],
    source: {
      kind: STOP_EVIDENCE_SOURCE_KIND,
      form: 'notice',
      summary: failed ? STOP_EVIDENCE_FAILED_SUMMARY : STOP_EVIDENCE_SUMMARY,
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

export function isVerificationCall(exec) {
  const cmd = extractShellCommand(exec)
  if (!cmd) return false
  return analyzeShellCommand(cmd).verified
}

/**
 * Register the stop-evidence guard on `ctx`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerStopEvidenceGuard(ctx, config = {}) {
  if (typeof ctx.on !== 'function') return () => {}

  /** @type {Map<string, { mutated: boolean, verified: boolean, lastVerificationFailed: boolean, nudgedTurn: number | null }>} */
  const turnState = new Map()
  const disposers = []

  const getState = (agentId) => {
    let s = turnState.get(agentId)
    if (!s) {
      s = { mutated: false, verified: false, lastVerificationFailed: false, nudgedTurn: null }
      turnState.set(agentId, s)
    }
    return s
  }

  const offResult = ctx.on('tools/result', (exec, result) => {
    if (!isPluginEnabled(config)) return
    const mode = readConfigValue(config.stopEvidenceMode, 'nudge')
    if (mode === 'off') return
    const agentId = String(exec?.agent?.id ?? 'default')
    const state = getState(agentId)
    const failed = isFailedToolResult(result)
    const incomplete = isIncompleteToolResult(result)

    if (SHELL_TOOL_RE.test(String(exec?.name ?? ''))) {
      const analysis = analyzeShellCommand(extractShellCommand(exec))
      if (analysis.mutated && !failed) {
        state.mutated = true
        state.verified = false
        state.lastVerificationFailed = false
      }
      if (analysis.verified) {
        if (failed) {
          state.verified = false
          state.lastVerificationFailed = true
        } else if (!incomplete && analysis.endedWithVerification) {
          state.verified = true
          state.lastVerificationFailed = false
        }
      }
      return
    }

    if (!failed && isMutatingTool(exec)) {
      state.mutated = true
      // Late edit invalidates earlier checks on prior bytes
      state.verified = false
      state.lastVerificationFailed = false
    }
  })
  if (typeof offResult === 'function') disposers.push(offResult)

  const offStopping = ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    if (!isPluginEnabled(config)) return
    const mode = readConfigValue(config.stopEvidenceMode, 'nudge')
    if (mode === 'off') return
    const agentId = String(agent?.id ?? 'default')
    const state = getState(agentId)

    const needsNudge = state.mutated && !state.verified && state.nudgedTurn !== turn
    if (needsNudge && agent && typeof agent.steer === 'function') {
      state.nudgedTurn = turn
      agent.steer(createStopEvidenceMessage({ verificationFailed: state.lastVerificationFailed }))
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
