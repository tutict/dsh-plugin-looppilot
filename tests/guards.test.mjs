import test from 'node:test'
import assert from 'node:assert/strict'

import { apply } from '../src/index.js'
import { registerRepeatFailureGuard } from '../src/guards/repeat-failure.js'
import { registerStopEvidenceGuard } from '../src/guards/stop-evidence.js'
import { registerAuthorityHintGuard } from '../src/guards/authority-hint.js'
import { registerGoalBridge } from '../src/goal-bridge.js'

function createMockCtx({ withSystemPrompt = true, withGoals = true } = {}) {
  const listeners = new Map()
  const sections = new Map()
  const effects = []

  const ctx = {
    skills: {
      registerProvider(factory) {
        factory({ signal: new AbortController().signal, invalidate() {} })
        return () => {}
      },
    },
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(handler)
      return () => {
        const list = listeners.get(event) ?? []
        const i = list.indexOf(handler)
        if (i >= 0) list.splice(i, 1)
      }
    },
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') effects.push(cleanup)
    },
  }

  if (withSystemPrompt) {
    ctx.systemPrompt = {
      section(spec) {
        sections.set(spec.name, spec)
        return () => sections.delete(spec.name)
      },
    }
  }
  if (withGoals) {
    ctx.goals = {}
  }

  return {
    ctx,
    sections,
    emit(event, ...args) {
      for (const h of listeners.get(event) ?? []) h(...args)
    },
    async runPreExecute(exec) {
      const handlers = [...(listeners.get('tools/pre-execute') ?? [])]
      let idx = 0
      const next = async () => {
        if (idx >= handlers.length) return { kind: 'allow' }
        const fn = handlers[idx++]
        return fn(exec, next)
      }
      return next()
    },
    disposeAll() {
      for (const fn of effects.reverse()) fn()
    },
  }
}

test('repeat-failure guard nudges on threshold and denies unchanged repeat in strict mode', async () => {
  const harness = createMockCtx()
  registerRepeatFailureGuard(harness.ctx, {
    repeatFailureMode: 'strict',
    repeatFailureThreshold: 2,
  })

  const section = harness.sections.get('looppilot:repeat-failure')
  assert.ok(section)
  assert.equal(section.interpolate, false)
  assert.equal(section.text(), '')

  const exec = { name: 'bash', arguments: { command: 'pytest' }, agent: { id: 'a1' } }

  // 1st failure: still below threshold
  harness.emit('tools/result', exec, { isError: true })
  assert.equal(section.text(), '')
  assert.deepEqual(await harness.runPreExecute(exec), { kind: 'allow' })

  // 2nd identical failure: triggers notice AND strict pre-execute deny on 3rd attempt
  harness.emit('tools/result', exec, { isError: true })
  assert.match(section.text(), /failed 2 consecutive times/i)

  const denied = await harness.runPreExecute(exec)
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /unchanged repeat/i)

  // Materially different command is allowed
  const changed = { name: 'bash', arguments: { command: 'pytest -k parser' }, agent: { id: 'a1' } }
  assert.deepEqual(await harness.runPreExecute(changed), { kind: 'allow' })

  // Passing run clears the notice
  harness.emit('tools/result', changed, { isError: false })
  assert.equal(section.text(), '')
})

test('stop-evidence guard nudges once when files mutated without verification, and stays silent when verified', () => {
  const harness = createMockCtx()
  registerStopEvidenceGuard(harness.ctx, { stopEvidenceMode: 'nudge' })

  const steered = []
  const agent = {
    id: 'a2',
    steer(msg) {
      steered.push(msg)
    },
  }

  // Edit without running verification -> nudges once at turn-stopping
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 1)
  assert.match(steered[0].content[0].text, /Verification Guard/i)

  // Second stop in same turn must NOT loop infinitely
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 1)

  // Turn 2: edit -> run test -> stop -> zero nudge
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'npm test' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 2 })
  assert.equal(steered.length, 1)

  // Turn 3: verification followed by a late edit invalidates prior check -> nudges once
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'npm test' }, agent }, { isError: false })
  harness.emit('tools/result', { name: 'write', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 3 })
  assert.equal(steered.length, 2)
})

test('authority-hint guard asks on high-risk shell commands and allows ordinary local commands', async () => {
  const harness = createMockCtx()
  registerAuthorityHintGuard(harness.ctx, { highRiskShellGuard: 'ask' })

  // Ordinary local commands pass right through
  assert.deepEqual(
    await harness.runPreExecute({ name: 'bash', arguments: { command: 'git status && npm test' } }),
    { kind: 'allow' },
  )

  // High-risk external/destructive commands escalate to native approval
  for (const cmd of [
    'git push origin main',
    'git reset --hard HEAD~1',
    'gh release create v1.0.0',
    'npm publish',
  ]) {
    const decision = await harness.runPreExecute({ name: 'bash', arguments: { command: cmd } })
    assert.equal(decision.kind, 'ask', `expected ask for: ${cmd}`)
    assert.ok(decision.displayReason?.en)
    assert.ok(decision.displayReason?.zh)
  }

  // Non-shell tool mentioning git push in content is untouched
  assert.deepEqual(
    await harness.runPreExecute({ name: 'write', arguments: { content: 'git push origin main' } }),
    { kind: 'allow' },
  )
})

test('goal-bridge warns when active native Goal approaches maxGoalRounds and clears on completion', () => {
  const harness = createMockCtx()
  registerGoalBridge(harness.ctx, { goalBudgetBridge: true, budgetWarningRemaining: 2 })

  const section = harness.sections.get('looppilot:goal-budget')
  assert.ok(section)
  assert.equal(section.interpolate, false)
  assert.equal(section.text(), '')

  // 2/10 rounds: plenty of room -> silent
  harness.emit('goal/changed', {
    agent: { id: 'a3' },
    change: {
      operation: 'create',
      goal: { objective: 'Refactor billing', phase: 'active', roundsStarted: 2, maxGoalRounds: 10 },
    },
  })
  assert.equal(section.text(), '')

  // 8/10 rounds: 2 remaining -> triggers budget warning
  harness.emit('goal/changed', {
    agent: { id: 'a3' },
    change: {
      operation: 'edit',
      goal: { objective: 'Refactor billing', phase: 'active', roundsStarted: 8, maxGoalRounds: 10 },
    },
  })
  assert.match(section.text(), /8\/10 rounds started/)
  assert.match(section.text(), /CHECKPOINT\.md/)

  // Goal completed -> clears immediately
  harness.emit('goal/changed', {
    agent: { id: 'a3' },
    change: {
      operation: 'complete',
      goal: { objective: 'Refactor billing', phase: 'complete', roundsStarted: 8, maxGoalRounds: 10 },
    },
  })
  assert.equal(section.text(), '')
})

test('apply() degrades gracefully when optional services (systemPrompt, goals) are absent and disposes cleanly', () => {
  const harness = createMockCtx({ withSystemPrompt: false, withGoals: false })
  assert.doesNotThrow(() => apply(harness.ctx))
  assert.doesNotThrow(() => harness.disposeAll())
})
