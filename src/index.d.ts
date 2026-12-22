export type VolatileOrValue<T> = T | { get(): T }

export interface StopEvidenceMessageSource {
  readonly kind: 'looppilot-stop-evidence'
  readonly form: 'notice'
  readonly summary: string
}

export interface LoopPilotPluginConfig {
  enabled?: VolatileOrValue<boolean>
  enableShortAlias?: VolatileOrValue<boolean>
  repeatFailureMode?: VolatileOrValue<'off' | 'nudge' | 'strict'>
  repeatFailureThreshold?: VolatileOrValue<number>
  stopEvidenceMode?: VolatileOrValue<'off' | 'nudge'>
  highRiskShellGuard?: VolatileOrValue<'off' | 'ask' | 'deny'>
  goalBudgetBridge?: VolatileOrValue<boolean>
  budgetWarningRemaining?: VolatileOrValue<number>
}

export const name: 'looppilot'

export const inject: {
  readonly required: readonly ['skills']
  readonly optional: readonly ['tools', 'systemPrompt', 'goals']
}

export const DEFAULT_CONFIG: Readonly<{
  enabled: boolean
  enableShortAlias: boolean
  repeatFailureMode: 'nudge'
  repeatFailureThreshold: number
  stopEvidenceMode: 'nudge'
  highRiskShellGuard: 'ask'
  goalBudgetBridge: boolean
  budgetWarningRemaining: number
}>

export function apply(ctx: unknown, config?: LoopPilotPluginConfig): void

declare const plugin: {
  name: typeof name
  inject: typeof inject
  apply: typeof apply
}

export default plugin
