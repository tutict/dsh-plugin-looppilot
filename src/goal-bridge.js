/**
 * LoopPilot Guard 4 — Native DSH Goal & Budget-Stop Bridge.
 *
 * Reuses DeepSeek Harness's native event-sourced `ctx.goals` service instead of
 * inventing a second planner. Reads the live goal projection via
 * `ctx.goals.get(agent)` during each prompt assembly (combined with any
 * claimed-but-not-yet-appended goal round from `agent/inbox/claimed`, and
 * falling back to `goal/changed` + `session/event` tracking when `ctx.goals.get`
 * is absent). When an active Goal approaches its `maxGoalRounds` ceiling,
 * dynamically injects a compact system-prompt section reminding the agent to
 * finish only the smallest safe verifiable unit and prepare an honest Budget
 * Stop + root `CHECKPOINT.md` with one Exact Resume Point.
 */
import { isPluginEnabled, readConfigValue } from './skill-provider.js'

function normalizeGoalSnapshot(goal) {
  if (!goal || typeof goal !== 'object' || goal.phase !== 'active') return null
  const maxGoalRounds = Number(goal.maxGoalRounds ?? 0)
  if (!Number.isFinite(maxGoalRounds) || maxGoalRounds <= 0) return null
  return {
    id: goal.id === undefined ? '' : String(goal.id),
    revision: Number(goal.revision ?? 0) || 0,
    objective: String(goal.objective ?? ''),
    phase: 'active',
    roundsStarted: Math.max(0, Number(goal.roundsStarted ?? 0) || 0),
    maxGoalRounds,
  }
}

function isGoalRoundSource(source) {
  return (
    source !== null &&
    typeof source === 'object' &&
    source.kind === 'goal' &&
    typeof source.round === 'number' &&
    Number.isSafeInteger(source.round) &&
    source.round > 0
  )
}

/**
 * Register the native Goal budget bridge on `ctx`.
 * Safely no-ops if `ctx.goals` or `ctx.systemPrompt` is absent.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerGoalBridge(ctx, config = {}) {
  // goals and systemPrompt are optional and may still be initializing when
  // this plugin applies on a fresh DSH start. Defer registration until both
  // services are active; Cordis disposes the child fiber with this plugin.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['systemPrompt', 'goals'], (scope) => {
      registerGoalBridgeWithServices(scope, config)
    })
    return () => {}
  }
  return registerGoalBridgeWithServices(ctx, config)
}

function registerGoalBridgeWithServices(ctx, config = {}) {
  const goals =
    ctx.goals ?? (typeof ctx.get === 'function' ? ctx.get('goals') : undefined)
  const systemPrompt =
    ctx.systemPrompt ?? (typeof ctx.get === 'function' ? ctx.get('systemPrompt') : undefined)
  if (!goals || !systemPrompt || typeof systemPrompt.section !== 'function') {
    return () => {}
  }

  /** @type {Map<string, { id: string, revision: number, objective: string, phase: string, roundsStarted: number, maxGoalRounds: number }>} */
  const activeGoals = new Map()
  /** @type {Map<string, { goalId: string, revision: number, round: number }>} */
  const claimedRounds = new Map()
  const disposers = []

  const applyClaimedRound = (agentId, goal) => {
    if (!goal) return null
    const claimed = claimedRounds.get(agentId)
    if (!claimed) return goal
    const idMatches = !goal.id || !claimed.goalId || claimed.goalId === goal.id
    const revMatches = !goal.revision || !claimed.revision || claimed.revision === goal.revision
    if (idMatches && revMatches && claimed.round > goal.roundsStarted) {
      return { ...goal, roundsStarted: claimed.round }
    }
    return goal
  }

  const resolveGoalForAssembly = (assembleContext, warnAt) => {
    const agent = assembleContext?.agent
    const agentId =
      agent?.id !== undefined
        ? String(agent.id)
        : assembleContext?.session?.id !== undefined
          ? String(assembleContext.session.id)
          : null

    // Primary path (DSH 0.3.x): read authoritative live projection directly from ctx.goals.get(agent)
    if (agent && typeof goals.get === 'function') {
      try {
        const live = goals.get(agent)
        const normalized = normalizeGoalSnapshot(live)
        return applyClaimedRound(String(agent.id ?? 'default'), normalized)
      } catch {
        // Non-live agent (e.g. diagnostic assembly) or corrupt projection — fall through safely
      }
    }

    // Scoped fallback when ctx.goals.get is absent or agent is not live
    if (agentId !== null) {
      return applyClaimedRound(agentId, activeGoals.get(agentId) ?? null)
    }

    // Zero-arg diagnostic call: inspect cached active goals
    for (const [id, cached] of activeGoals.entries()) {
      const effective = applyClaimedRound(id, cached)
      if (effective && effective.phase === 'active') {
        const remaining = effective.maxGoalRounds - effective.roundsStarted
        if (remaining <= warnAt) return effective
      }
    }
    return null
  }

  const renderSection = (assembleContext) => {
    if (!isPluginEnabled(config)) return ''
    const enabled = Boolean(readConfigValue(config.goalBudgetBridge, true))
    if (!enabled) return ''
    const warnAt = Math.max(1, Number(readConfigValue(config.budgetWarningRemaining, 2)) || 2)
    const goal = resolveGoalForAssembly(assembleContext, warnAt)
    if (!goal || goal.phase !== 'active') return ''
    const remaining = goal.maxGoalRounds - goal.roundsStarted
    if (remaining <= warnAt) {
      return (
        `[LoopPilot Goal Budget Notice] Native Goal is near its round cap ` +
        `(${goal.roundsStarted}/${goal.maxGoalRounds} rounds started; ${Math.max(0, remaining)} remaining). ` +
        'Finish only the smallest safe verifiable unit, preserve observed evidence, ' +
        'and prepare an honest Budget Stop with root `CHECKPOINT.md` and one Exact Resume Point if criteria remain unmet.'
      )
    }
    return ''
  }

  const disposeSection = systemPrompt.section({
    name: 'looppilot:goal-budget',
    order: 625,
    text: renderSection,
    interpolate: false,
    replacement: 'LoopPilot Goal budget status updated.',
    retirement: 'LoopPilot Goal budget notice no longer applies.',
  })
  if (typeof disposeSection === 'function') disposers.push(disposeSection)

  if (typeof ctx.on === 'function') {
    const offGoal = ctx.on('goal/changed', (payload) => {
      const agentId = String(payload?.agent?.id ?? 'default')
      claimedRounds.delete(agentId)
      const normalized = normalizeGoalSnapshot(payload?.change?.goal)
      if (!normalized) {
        activeGoals.delete(agentId)
        return
      }
      activeGoals.set(agentId, normalized)
    })
    if (typeof offGoal === 'function') disposers.push(offGoal)

    // Capture a goal continuation round as soon as the inbox claims it (before step() appends user/message)
    const offClaimed = ctx.on('agent/inbox/claimed', (payload) => {
      const source = payload?.message?.source
      if (!isGoalRoundSource(source)) return
      const agentId = String(payload?.agent?.id ?? 'default')
      claimedRounds.set(agentId, {
        goalId: String(source.goalId ?? ''),
        revision: Number(source.revision ?? 0) || 0,
        round: source.round,
      })
    })
    if (typeof offClaimed === 'function') disposers.push(offClaimed)

    const offDiscarded = ctx.on('agent/inbox/discarded', (payload) => {
      const source = payload?.message?.source
      if (!isGoalRoundSource(source)) return
      const agentId = String(payload?.agent?.id ?? 'default')
      claimedRounds.delete(agentId)
    })
    if (typeof offDiscarded === 'function') disposers.push(offDiscarded)

    // Keep fallback cache synchronized with session-level goal round admissions and changes
    const offSessionEvent = ctx.on('session/event', (session, event) => {
      if (!event || typeof event !== 'object') return
      const sessionId = String(session?.id ?? 'default')
      if (event.type === 'user/message') {
        const source = event.data?.source
        if (!isGoalRoundSource(source)) return
        claimedRounds.delete(sessionId)
        const cached = activeGoals.get(sessionId)
        if (!cached) return
        const idMatches = !cached.id || !source.goalId || cached.id === String(source.goalId)
        const revMatches = !cached.revision || !source.revision || cached.revision === Number(source.revision)
        if (idMatches && revMatches && source.round > cached.roundsStarted) {
          cached.roundsStarted = source.round
        }
        return
      }
      if (event.type === 'goal/change') {
        claimedRounds.delete(sessionId)
        const change = event.data
        if (!change || change.operation === 'clear') {
          activeGoals.delete(sessionId)
          return
        }
        const normalized = normalizeGoalSnapshot({
          ...change.goal,
          roundsStarted: change.roundsStarted,
        })
        if (!normalized) {
          activeGoals.delete(sessionId)
        } else {
          activeGoals.set(sessionId, normalized)
        }
        return
      }
      if (event.type === 'turn/end') {
        claimedRounds.delete(sessionId)
      }
    })
    if (typeof offSessionEvent === 'function') disposers.push(offSessionEvent)

    const offDisposed = ctx.on('agent/disposed', (payload) => {
      const agentId = String(payload?.agent?.id ?? 'default')
      activeGoals.delete(agentId)
      claimedRounds.delete(agentId)
    })
    if (typeof offDisposed === 'function') disposers.push(offDisposed)
  }

  return () => {
    activeGoals.clear()
    claimedRounds.clear()
    for (const d of disposers.reverse()) d()
  }
}
