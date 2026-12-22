/**
 * DeepSeek Harness (dsh) Cordis plugin entry for LoopPilot.
 *
 * Pure ESM JavaScript with zero build step (avoids pnpm >=10 allowBuilds prompts
 * when installed directly via `dsh plugin add github:tutict/dsh-plugin-looppilot`).
 *
 * Combines:
 * - v0.1: Bundled LoopPilot SkillProvider (`ctx.skills`, 79 pure-runtime files)
 * - v0.2: Optional runtime guards wired into real Cordis lifecycle & tool events
 *         (repeat-failure circuit breaker, verification-before-stop nudge,
 *          high-risk shell approval gate, and native `ctx.goals` budget bridge).
 */
import { registerLoopPilotSkill } from './skill-provider.js'
import { registerRepeatFailureGuard } from './guards/repeat-failure.js'
import { registerStopEvidenceGuard } from './guards/stop-evidence.js'
import { registerAuthorityHintGuard } from './guards/authority-hint.js'
import { registerGoalBridge } from './goal-bridge.js'

export const name = 'looppilot'

// Cordis 4.2.1 treats every key of an inject map as a required service name.
// Only `skills` is required; optional services (`systemPrompt`, `goals`) are
// deferred via `ctx.inject()` so they activate cleanly on fresh DSH startup.
export const inject = ['skills']

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  enableShortAlias: true,
  repeatFailureMode: 'nudge',
  repeatFailureThreshold: 2,
  stopEvidenceMode: 'nudge',
  highRiskShellGuard: 'ask',
  goalBudgetBridge: true,
  budgetWarningRemaining: 2,
})

/**
 * Register LoopPilot bundled Skill and optional runtime guards on a Cordis context.
 * @param {any} ctx
 * @param {object} [config]
 */
export function apply(ctx, config = DEFAULT_CONFIG) {
  const disposers = [
    registerLoopPilotSkill(ctx, config),
    registerRepeatFailureGuard(ctx, config),
    registerStopEvidenceGuard(ctx, config),
    registerAuthorityHintGuard(ctx, config),
    registerGoalBridge(ctx, config),
  ]

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      for (const dispose of disposers.reverse()) {
        if (typeof dispose === 'function') dispose()
      }
    })
  }
}

export default {
  name,
  inject,
  apply,
}
