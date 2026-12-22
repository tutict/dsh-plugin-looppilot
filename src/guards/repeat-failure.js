/**
 * LoopPilot Guard 1 — Repeat-Failure Circuit Breaker.
 *
 * Enforces Loop Invariant #1: MUST NOT repeat an unchanged failed action
 * without a material change in inputs, environment, assumptions, or strategy.
 *
 * Hooks:
 * - `tools/result` (emit): tracks consecutive failures per (agent, tool, canonical args),
 *   retaining counts across unrelated read-only calls and clearing on same-signature
 *   success or material workspace mutations.
 * - `tools/pre-execute` (waterfall): in `strict` mode, denies unchanged repeats once
 *   the configured threshold is reached.
 * - `ctx.systemPrompt.section()` (optional): injects a concise root-cause diagnosis
 *   nudge when the repeat threshold is hit, and retires it once the failure clears.
 */
import { isPluginEnabled, readConfigValue } from '../skill-provider.js'
import { isMutatingTool } from './shell-analysis.js'

const MAX_TRACKED_SIGNATURES_PER_AGENT = 64

const INFRA_ERROR_CODES = new Set([
  'ABORTED',
  'ABORTED_BEFORE_DISPATCH',
  'APPROVAL_CANCELLED',
  'HOST_UNAVAILABLE',
  'TOOL_CONTEXT_UNAVAILABLE',
  'SANDBOX_RUNNER_FAILED',
  'SPAWN_FAILED',
])

const FAIL_MARKER_RE = /^\[(?:exit code:\s*[1-9]\d*|killed by signal:\s*[^\]]+|timed out after\s+[^\]]+)\]$/m
const STILL_RUNNING_MARKER_RE = /^\[still running after\s+[^\]]+\]$/m

function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`
  }
  const keys = Object.keys(value).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

function getLastTextContent(result) {
  const content = result?.content
  if (!Array.isArray(content)) return ''
  for (let i = content.length - 1; i >= 0; i--) {
    const block = content[i]
    if (block && block.type === 'text' && typeof block.text === 'string') {
      return block.text
    }
  }
  return ''
}

export function fingerprintToolCall(exec) {
  const toolName = String(exec?.name ?? 'unknown')
  const argsSig = stableStringify(exec?.arguments ?? null)
  return `${toolName}:${argsSig}`
}

/**
 * Determine whether a tool execution outcome failed, covering both `isError: true`
 * failures and real DSH `bash`/`pwsh` results where non-zero exits, signals, or
 * timeouts arrive with `isError: false` and structured `result.value` / exit markers.
 * @param {any} result
 * @returns {boolean}
 */
export function isFailedToolResult(result) {
  if (!result || typeof result !== 'object') return false
  if (result.isError === true || result.kind === 'failure') return true
  if (typeof result.exitCode === 'number' && result.exitCode !== 0) return true
  if (result.timedOut === true || result.aborted === true) return true
  if (typeof result.signal === 'string' && result.signal.length > 0) return true

  const val = result.value
  if (val && typeof val === 'object') {
    if (typeof val.exitCode === 'number' && val.exitCode !== 0) return true
    if (val.timedOut === true || val.aborted === true) return true
    if (typeof val.signal === 'string' && val.signal.length > 0) return true
    if (val.sandbox && typeof val.sandbox === 'object') {
      if (val.sandbox.denied === true || val.sandbox.runnerFailed === true) return true
    }
    if (val.exitCode === 0 && !val.timedOut && !val.aborted && !val.signal) {
      return false
    }
  }

  const tailText = getLastTextContent(result)
  if (tailText && FAIL_MARKER_RE.test(tailText)) return true
  return false
}

/**
 * Determine whether a tool result represents a background/promoted shell job
 * that is still running and has not yet produced a final pass/fail outcome.
 * @param {any} result
 * @returns {boolean}
 */
export function isIncompleteToolResult(result) {
  if (!result || typeof result !== 'object') return false
  const kind = result.value?.kind
  if (kind === 'background' || kind === 'promoted') return true
  const tailText = getLastTextContent(result)
  if (tailText && STILL_RUNNING_MARKER_RE.test(tailText)) return true
  return false
}

/**
 * Determine whether a failed tool result is a host/sandbox/spawn/cancellation
 * infrastructure error rather than an unchanged command/business failure.
 * @param {any} result
 * @returns {boolean}
 */
export function isInfrastructureToolFailure(result) {
  if (!result || typeof result !== 'object') return false
  if (result.value?.sandbox?.runnerFailed === true) return true
  const info = result.error?.info
  if (info && typeof info === 'object') {
    const code = typeof info.code === 'string' ? info.code : ''
    const name = typeof info.name === 'string' ? info.name : ''
    if (INFRA_ERROR_CODES.has(code)) return true
    if (/^(?:SPAWN_|SANDBOX_RUNNER_)/i.test(code)) return true
    if (/^(?:SubprocessSpawnError|AbortError)$/i.test(name)) return true
  }
  return false
}

function getAgentKey(exec) {
  return String(exec?.agent?.id ?? 'default')
}

function findMostRecentStuck(agentMap, threshold) {
  if (!agentMap || agentMap.size === 0) return null
  let latest = null
  for (const entry of agentMap.values()) {
    if (entry.count >= threshold) latest = entry
  }
  return latest
}

/**
 * Register the repeat-failure guard on `ctx`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerRepeatFailureGuard(ctx, config = {}) {
  if (typeof ctx.on !== 'function') return () => {}

  /** @type {Map<string, Map<string, { sig: string, count: number, toolName: string }>>} */
  const failuresByAgent = new Map()
  const disposers = []

  const formatNotice = (stuck) =>
    `[LoopPilot Repeat-Failure Guard] Tool \`${stuck.toolName}\` failed ${stuck.count} consecutive times with identical arguments. ` +
    'Stop repeating the unchanged call: inspect the complete error/traceback output, isolate the root cause, ' +
    'change inputs/assumptions/strategy, or report Blocked/Budget Stop honestly.'

  const renderNotice = (assembleContext) => {
    if (!isPluginEnabled(config)) return ''
    const mode = readConfigValue(config.repeatFailureMode, 'nudge')
    if (mode === 'off') return ''
    const threshold = Math.max(1, Number(readConfigValue(config.repeatFailureThreshold, 2)) || 2)
    const agentId =
      assembleContext?.agent?.id !== undefined
        ? String(assembleContext.agent.id)
        : assembleContext?.session?.id !== undefined
          ? String(assembleContext.session.id)
          : null

    if (agentId !== null) {
      const stuck = findMostRecentStuck(failuresByAgent.get(agentId), threshold)
      return stuck ? formatNotice(stuck) : ''
    }

    for (const agentMap of failuresByAgent.values()) {
      const stuck = findMostRecentStuck(agentMap, threshold)
      if (stuck) return formatNotice(stuck)
    }
    return ''
  }

  const registerNoticeSection = (promptCtx, ownedByChild) => {
    const systemPrompt =
      promptCtx.systemPrompt ??
      (typeof promptCtx.get === 'function' ? promptCtx.get('systemPrompt') : undefined)
    if (!systemPrompt || typeof systemPrompt.section !== 'function') return
    const disposeSection = systemPrompt.section({
      name: 'looppilot:repeat-failure',
      order: 620,
      text: renderNotice,
      interpolate: false,
      replacement: 'LoopPilot repeat-failure diagnostic state updated.',
      retirement: 'LoopPilot repeat-failure diagnostic notice cleared.',
    })
    if (!ownedByChild && typeof disposeSection === 'function') disposers.push(disposeSection)
  }

  // systemPrompt is optional and may still be initializing when this plugin
  // applies on a fresh DSH start. Defer the section until it is active.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['systemPrompt'], (promptCtx) => {
      registerNoticeSection(promptCtx, true)
    })
  } else {
    registerNoticeSection(ctx, false)
  }

  const offResult = ctx.on('tools/result', (exec, result) => {
    if (!isPluginEnabled(config)) return
    const mode = readConfigValue(config.repeatFailureMode, 'nudge')
    if (mode === 'off') return
    const agentKey = getAgentKey(exec)
    const sig = fingerprintToolCall(exec)

    if (isFailedToolResult(result)) {
      if (isInfrastructureToolFailure(result)) return
      let agentMap = failuresByAgent.get(agentKey)
      if (!agentMap) {
        agentMap = new Map()
        failuresByAgent.set(agentKey, agentMap)
      }
      const prev = agentMap.get(sig)
      if (prev) {
        agentMap.delete(sig)
        prev.count += 1
        agentMap.set(sig, prev)
      } else {
        if (agentMap.size >= MAX_TRACKED_SIGNATURES_PER_AGENT) {
          const oldestKey = agentMap.keys().next().value
          if (oldestKey !== undefined) agentMap.delete(oldestKey)
        }
        agentMap.set(sig, {
          sig,
          count: 1,
          toolName: String(exec?.name ?? 'unknown'),
        })
      }
      return
    }

    if (isIncompleteToolResult(result)) return

    // A successful mutating tool changes workspace state materially, so previously
    // failing checks/commands may now be legitimately retried.
    if (isMutatingTool(exec)) {
      failuresByAgent.delete(agentKey)
      return
    }

    // Read-only / unrelated success clears only its own signature, preserving
    // failure counts for other unchanged failing calls.
    const agentMap = failuresByAgent.get(agentKey)
    if (agentMap) {
      agentMap.delete(sig)
      if (agentMap.size === 0) failuresByAgent.delete(agentKey)
    }
  })
  if (typeof offResult === 'function') disposers.push(offResult)

  const offPre = ctx.on('tools/pre-execute', async (exec, next) => {
    if (!isPluginEnabled(config)) {
      return next()
    }
    const mode = readConfigValue(config.repeatFailureMode, 'nudge')
    if (mode !== 'strict') {
      return next()
    }
    const threshold = Math.max(1, Number(readConfigValue(config.repeatFailureThreshold, 2)) || 2)
    const agentKey = getAgentKey(exec)
    const sig = fingerprintToolCall(exec)
    const prev = failuresByAgent.get(agentKey)?.get(sig)
    if (prev && prev.count >= threshold) {
      return {
        kind: 'deny',
        reason:
          `LoopPilot blocked an unchanged repeat of failing tool \`${prev.toolName}\` ` +
          `(failed ${prev.count} consecutive times). Diagnose the complete error output and ` +
          'make a material change to inputs, environment, or strategy before retrying, or stop honestly.',
      }
    }
    return next()
  })
  if (typeof offPre === 'function') disposers.push(offPre)

  const offDisposed = ctx.on('agent/disposed', (payload) => {
    failuresByAgent.delete(String(payload?.agent?.id ?? 'default'))
  })
  if (typeof offDisposed === 'function') disposers.push(offDisposed)

  return () => {
    failuresByAgent.clear()
    for (const d of disposers.reverse()) d()
  }
}
