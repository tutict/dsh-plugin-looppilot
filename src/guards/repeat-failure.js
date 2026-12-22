/**
 * LoopPilot Guard 1 — Repeat-Failure Circuit Breaker.
 *
 * Enforces Loop Invariant #1: MUST NOT repeat an unchanged failed action
 * without a material change in inputs, environment, assumptions, or strategy.
 *
 * Hooks:
 * - `tools/result` (emit): tracks consecutive failures per (agent, tool, canonical args).
 * - `tools/pre-execute` (waterfall): in `strict` mode, denies unchanged repeats once
 *   the configured threshold is reached.
 * - `ctx.systemPrompt.section()` (optional): injects a concise root-cause diagnosis
 *   nudge when the repeat threshold is hit, and retires it once the failure clears.
 */
import { readConfigValue } from '../skill-provider.js'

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

export function fingerprintToolCall(exec) {
  const toolName = String(exec?.name ?? 'unknown')
  const argsSig = stableStringify(exec?.arguments ?? null)
  return `${toolName}:${argsSig}`
}

export function isFailedToolResult(result) {
  if (!result || typeof result !== 'object') return false
  if (result.isError === true || result.kind === 'failure') return true
  if (typeof result.exitCode === 'number' && result.exitCode !== 0) return true
  return false
}

function getAgentKey(exec) {
  return String(exec?.agent?.id ?? 'default')
}

/**
 * Register the repeat-failure guard on `ctx`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerRepeatFailureGuard(ctx, config = {}) {
  if (typeof ctx.on !== 'function') return () => {}

  /** @type {Map<string, { sig: string, count: number, toolName: string }>} */
  const stateByAgent = new Map()
  const disposers = []

  const formatNotice = (stuck) =>
    `[LoopPilot Repeat-Failure Guard] Tool \`${stuck.toolName}\` failed ${stuck.count} consecutive times with identical arguments. ` +
    'Stop repeating the unchanged call: inspect the complete error/traceback output, isolate the root cause, ' +
    'change inputs/assumptions/strategy, or report Blocked/Budget Stop honestly.'

  const renderNotice = (assembleContext) => {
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
      const entry = stateByAgent.get(agentId)
      return entry && entry.count >= threshold ? formatNotice(entry) : ''
    }

    const stuck = [...stateByAgent.values()].find((entry) => entry.count >= threshold)
    return stuck ? formatNotice(stuck) : ''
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
    const mode = readConfigValue(config.repeatFailureMode, 'nudge')
    if (mode === 'off') return
    const agentKey = getAgentKey(exec)
    const sig = fingerprintToolCall(exec)

    if (isFailedToolResult(result)) {
      const prev = stateByAgent.get(agentKey)
      if (prev && prev.sig === sig) {
        prev.count += 1
      } else {
        stateByAgent.set(agentKey, {
          sig,
          count: 1,
          toolName: String(exec?.name ?? 'unknown'),
        })
      }
    } else {
      stateByAgent.delete(agentKey)
    }
  })
  if (typeof offResult === 'function') disposers.push(offResult)

  const offPre = ctx.on('tools/pre-execute', async (exec, next) => {
    const mode = readConfigValue(config.repeatFailureMode, 'nudge')
    if (mode !== 'strict') {
      return next()
    }
    const threshold = Math.max(1, Number(readConfigValue(config.repeatFailureThreshold, 2)) || 2)
    const agentKey = getAgentKey(exec)
    const prev = stateByAgent.get(agentKey)
    const sig = fingerprintToolCall(exec)
    if (prev && prev.sig === sig && prev.count >= threshold) {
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
    stateByAgent.delete(String(payload?.agent?.id ?? 'default'))
  })
  if (typeof offDisposed === 'function') disposers.push(offDisposed)

  return () => {
    stateByAgent.clear()
    for (const d of disposers.reverse()) d()
  }
}
