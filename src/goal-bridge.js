/**
 * LoopPilot Guard 4 — Native DSH Goal & Budget-Stop Bridge.
 *
 * Reuses DeepSeek Harness's native event-sourced `ctx.goals` service instead of
 * inventing a second planner. When an active Goal approaches its `maxGoalRounds`
 * ceiling, dynamically injects a compact system-prompt section reminding the
 * agent to finish only the smallest safe verifiable unit and prepare an honest
 * Budget Stop + root `CHECKPOINT.md` with one Exact Resume Point.
 */
import { readConfigValue } from './skill-provider.js'

/**
 * Register the native Goal budget bridge on `ctx`.
 * Safely no-ops if `ctx.goals` or `ctx.systemPrompt` is absent.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerGoalBridge(ctx, config = {}) {
  if (!ctx.goals || !ctx.systemPrompt || typeof ctx.systemPrompt.section !== 'function') {
    return () => {}
  }

  /** @type {Map<string, { objective: string, phase: string, roundsStarted: number, maxGoalRounds: number }>} */
  const activeGoals = new Map()
  const disposers = []

  const renderSection = () => {
    const enabled = Boolean(readConfigValue(config.goalBudgetBridge, true))
    if (!enabled) return ''
    const warnAt = Math.max(1, Number(readConfigValue(config.budgetWarningRemaining, 2)) || 2)
    for (const goal of activeGoals.values()) {
      if (goal.phase !== 'active') continue
      const remaining = goal.maxGoalRounds - goal.roundsStarted
      if (remaining <= warnAt) {
        return (
          `[LoopPilot Goal Budget Notice] Native Goal is near its round cap ` +
          `(${goal.roundsStarted}/${goal.maxGoalRounds} rounds started; ${Math.max(0, remaining)} remaining). ` +
          'Finish only the smallest safe verifiable unit, preserve observed evidence, ' +
          'and prepare an honest Budget Stop with root `CHECKPOINT.md` and one Exact Resume Point if criteria remain unmet.'
        )
      }
    }
    return ''
  }

  const disposeSection = ctx.systemPrompt.section({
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
      const goal = payload?.change?.goal
      if (!goal || goal.phase !== 'active') {
        activeGoals.delete(agentId)
        return
      }
      activeGoals.set(agentId, {
        objective: String(goal.objective ?? ''),
        phase: String(goal.phase),
        roundsStarted: Number(goal.roundsStarted ?? 0),
        maxGoalRounds: Number(goal.maxGoalRounds ?? 0),
      })
    })
    if (typeof offGoal === 'function') disposers.push(offGoal)
  }

  return () => {
    activeGoals.clear()
    for (const d of disposers.reverse()) d()
  }
}
