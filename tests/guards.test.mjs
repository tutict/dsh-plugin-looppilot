import test from 'node:test'
import assert from 'node:assert/strict'

import { apply } from '../src/index.js'
import {
  isFailedToolResult,
  isInfrastructureToolFailure,
  registerRepeatFailureGuard,
} from '../src/guards/repeat-failure.js'
import {
  STOP_EVIDENCE_SOURCE_KIND,
  createStopEvidenceMessage,
  isMutatingTool,
  isVerificationCall,
  registerStopEvidenceGuard,
} from '../src/guards/stop-evidence.js'
import { registerAuthorityHintGuard } from '../src/guards/authority-hint.js'
import { registerGoalBridge } from '../src/goal-bridge.js'

function assertValidDshUserMessage(msg) {
  assert.equal(typeof msg, 'object')
  assert.notEqual(msg, null)
  assert.equal(typeof msg.id, 'string')
  assert.ok(msg.id.length > 0, 'UserMessage.id must be a non-empty string')
  assert.equal(msg.role, 'user', 'UserMessage.role must be "user"')
  assert.ok(Array.isArray(msg.content) && msg.content.length > 0, 'UserMessage.content must be a non-empty array')
  for (const block of msg.content) {
    assert.equal(block.type, 'text')
    assert.equal(typeof block.text, 'string')
  }
  assert.equal(typeof msg.source, 'object')
  assert.notEqual(msg.source, null)
  assert.equal(typeof msg.source.kind, 'string')
  assert.ok(msg.source.kind.length > 0, 'UserMessage.source.kind must be a non-empty string')
  assert.notEqual(msg.source.kind, 'plugin', 'UserMessage.source.kind must not use generic "plugin"')
  assert.equal(msg.source.kind, STOP_EVIDENCE_SOURCE_KIND)
  assert.equal(msg.source.form, 'notice')
  assert.equal(typeof msg.source.summary, 'string')
  assert.ok(msg.source.summary.length > 0 && msg.source.summary.length <= 120)
  assert.equal(Object.isFrozen(msg), true, 'UserMessage should be frozen')
  assert.equal(Object.isFrozen(msg.content), true, 'UserMessage.content should be frozen')
  assert.equal(Object.isFrozen(msg.source), true, 'UserMessage.source should be frozen')
  assert.deepEqual(JSON.parse(JSON.stringify(msg)), msg, 'UserMessage must be losslessly JSON-serializable')
}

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
    get(serviceName) {
      return ctx[serviceName]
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
  assert.match(section.text({ agent: { id: 'a1' } }), /failed 2 consecutive times/i)
  assert.match(section.text(), /failed 2 consecutive times/i)
  // Per-agent isolation: another agent must not see a1's repeat-failure notice
  assert.equal(section.text({ agent: { id: 'a-other' } }), '')

  const denied = await harness.runPreExecute(exec)
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /unchanged repeat/i)

  // Materially different read-only command is allowed, and succeeding on an UNRELATED
  // read-only call MUST NOT clear the repeat-failure state for the original failing call!
  const unrelatedRead = { name: 'read', arguments: { path: 'other.js' }, agent: { id: 'a1' } }
  assert.deepEqual(await harness.runPreExecute(unrelatedRead), { kind: 'allow' })
  harness.emit('tools/result', unrelatedRead, { isError: false })
  assert.match(section.text({ agent: { id: 'a1' } }), /failed 2 consecutive times/i)
  const stillDenied = await harness.runPreExecute(exec)
  assert.equal(stillDenied.kind, 'deny')

  // Materially different verification command is allowed, but still does not clear `pytest`
  const changed = { name: 'bash', arguments: { command: 'pytest -k parser' }, agent: { id: 'a1' } }
  assert.deepEqual(await harness.runPreExecute(changed), { kind: 'allow' })
  harness.emit('tools/result', changed, { isError: false })
  assert.equal((await harness.runPreExecute(exec)).kind, 'deny')

  // A successful material workspace edit clears prior failure state so re-running `pytest` is allowed
  const editCall = { name: 'edit', arguments: { path: 'app.py' }, agent: { id: 'a1' } }
  harness.emit('tools/result', editCall, { isError: false })
  assert.equal(section.text({ agent: { id: 'a1' } }), '')
  assert.equal(section.text(), '')
  assert.deepEqual(await harness.runPreExecute(exec), { kind: 'allow' })
})

test('repeat-failure detects DSH non-zero shell exits, clears on same-signature success, and ignores infra errors', async () => {
  const harness = createMockCtx()
  registerRepeatFailureGuard(harness.ctx, {
    repeatFailureMode: 'strict',
    repeatFailureThreshold: 2,
  })
  const section = harness.sections.get('looppilot:repeat-failure')
  const cmd = { name: 'bash', arguments: { command: 'npm test' }, agent: { id: 'a-shell' } }

  // Infrastructure/abort/sandbox-runner failures must NOT count as unchanged business retries
  const abortedResult = { isError: true, error: { message: 'aborted', info: { name: 'AbortError', code: 'ABORTED' } } }
  const runnerFailedResult = { isError: false, value: { kind: 'foreground', exitCode: 1, sandbox: { mode: 'strict', denied: false, runnerFailed: true } } }
  assert.equal(isInfrastructureToolFailure(abortedResult), true)
  assert.equal(isInfrastructureToolFailure(runnerFailedResult), true)
  harness.emit('tools/result', cmd, abortedResult)
  harness.emit('tools/result', cmd, runnerFailedResult)
  assert.equal(section.text({ agent: { id: 'a-shell' } }), '')
  assert.deepEqual(await harness.runPreExecute(cmd), { kind: 'allow' })

  // Real DSH bash non-zero exits carry isError: false + value.exitCode !== 0 (or [exit code: N] marker)
  const nonZeroStructured = { isError: false, value: { kind: 'foreground', exitCode: 1, timedOut: false, signal: null } }
  const nonZeroMarker = { isError: false, content: [{ type: 'text', text: 'FAIL\n[exit code: 1]' }] }
  assert.equal(isFailedToolResult(nonZeroStructured), true)
  assert.equal(isFailedToolResult(nonZeroMarker), true)

  harness.emit('tools/result', cmd, nonZeroStructured)
  harness.emit('tools/result', cmd, nonZeroMarker)
  assert.match(section.text({ agent: { id: 'a-shell' } }), /failed 2 consecutive times/i)
  assert.equal((await harness.runPreExecute(cmd)).kind, 'deny')

  // Succeeding on the exact same signature clears it
  harness.emit('tools/result', cmd, { isError: false, value: { kind: 'foreground', exitCode: 0 } })
  assert.equal(section.text({ agent: { id: 'a-shell' } }), '')
  assert.deepEqual(await harness.runPreExecute(cmd), { kind: 'allow' })
})

test('stop-evidence guard nudges once with a valid DSH UserMessage when files mutated without passing verification', () => {
  const harness = createMockCtx()
  registerStopEvidenceGuard(harness.ctx, { stopEvidenceMode: 'nudge' })

  const steered = []
  const agent = {
    id: 'a2',
    steer(msg) {
      steered.push(msg)
    },
  }

  // Turn 1: Edit without running verification -> nudges once at turn-stopping
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 1)
  assertValidDshUserMessage(steered[0])
  assert.match(steered[0].content[0].text, /Verification Guard/i)

  // Second stop in same turn must NOT loop infinitely
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 1)

  // Turn 2: edit -> PASSING test -> stop -> zero nudge
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'npm test' }, agent }, { isError: false, value: { kind: 'foreground', exitCode: 0 } })
  harness.emit('agent/turn-stopping', { agent, turn: 2 })
  assert.equal(steered.length, 1)

  // Turn 3: verification followed by a late edit invalidates prior check -> nudges once
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'npm test' }, agent }, { isError: false })
  harness.emit('tools/result', { name: 'write', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 3 })
  assert.equal(steered.length, 2)
  assertValidDshUserMessage(steered[1])
  assert.notEqual(steered[0].id, steered[1].id)

  // Turn 4: edit -> FAILED npm test (both isError: true and real DSH exitCode: 1) MUST NOT count as verified!
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit(
    'tools/result',
    { name: 'bash', arguments: { command: 'npm test' }, agent },
    { isError: false, value: { kind: 'foreground', exitCode: 1, timedOut: false, signal: null } },
  )
  harness.emit('agent/turn-stopping', { agent, turn: 4 })
  assert.equal(steered.length, 3)
  assertValidDshUserMessage(steered[2])
  assert.match(steered[2].content[0].text, /verification check failed/i)
  harness.emit('agent/turn-stopping', { agent, turn: 4 })

  // Turn 5: edit -> background/promoted verification still running MUST NOT count as verified!
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'app.js' }, agent }, { isError: false })
  harness.emit(
    'tools/result',
    { name: 'bash', arguments: { command: 'npm test' }, agent },
    { isError: false, value: { kind: 'promoted', jobId: 'j1', timeoutMs: 5000, output: '' } },
  )
  harness.emit('agent/turn-stopping', { agent, turn: 5 })
  assert.equal(steered.length, 4)
  harness.emit('agent/turn-stopping', { agent, turn: 5 })
})

test('stop-evidence accurately classifies shell verification/mutation segments and str_replace_editor', () => {
  // False-positive verification cases: quoted strings, commit messages, comments, grep
  for (const cmd of [
    'echo "npm test"',
    "echo 'pytest -q'",
    'git commit -m "fix: make npm test pass"',
    '# npm test',
    'cat package.json | grep vitest',
    'Write-Output "cargo test"',
  ]) {
    assert.equal(isVerificationCall({ name: 'bash', arguments: { command: cmd } }), false, `must NOT treat as verification: ${cmd}`)
  }

  // True-positive verification cases
  for (const cmd of [
    'npm test',
    'CI=1 pnpm run typecheck',
    'node --test tests/*.test.mjs',
    'python -m pytest -q',
    'uv run ruff check .',
    'git -C repo diff --check',
    'cargo clippy --all-targets',
  ]) {
    assert.equal(isVerificationCall({ name: 'bash', arguments: { command: cmd } }), true, `expected verification: ${cmd}`)
  }

  // str_replace_editor: view is read-only; str_replace / create / insert are mutating
  assert.equal(isMutatingTool({ name: 'str_replace_editor', arguments: { command: 'view', path: '/a.js' } }), false)
  assert.equal(isMutatingTool({ name: 'str_replace_editor', arguments: { command: 'str_replace', path: '/a.js' } }), true)
  assert.equal(isMutatingTool({ name: 'str_replace_editor', arguments: { command: 'create', path: '/a.js' } }), true)

  // Shell mutations vs non-mutating shell commands
  for (const cmd of [
    'Set-Content -Path app.js -Value "hello"',
    'Get-Content a.txt | Out-File b.txt',
    "sed -i 's/foo/bar/' app.js",
    'echo "hi" > out.txt',
    'echo "hi" >> out.txt',
  ]) {
    assert.equal(isMutatingTool({ name: 'pwsh', arguments: { command: cmd } }), true, `expected shell mutation: ${cmd}`)
  }
  for (const cmd of [
    'echo "a > b"',
    'npm test 2>/dev/null',
    'Get-Content app.js',
    "sed 's/foo/bar/' app.js",
  ]) {
    assert.equal(isMutatingTool({ name: 'pwsh', arguments: { command: cmd } }), false, `must NOT treat as shell mutation: ${cmd}`)
  }

  // End-to-end guard behavior for echo "npm test", str_replace_editor, shell mutation, and compound ordering
  const harness = createMockCtx()
  registerStopEvidenceGuard(harness.ctx, { stopEvidenceMode: 'nudge' })
  const steered = []
  const agent = { id: 'a-parse', steer: (m) => steered.push(m) }

  // str_replace_editor str_replace + echo "npm test" -> still unverified -> nudges!
  harness.emit('tools/result', { name: 'str_replace_editor', arguments: { command: 'str_replace', path: '/app.js' }, agent }, { isError: false })
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'echo "npm test"' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 1)
  harness.emit('agent/turn-stopping', { agent, turn: 1 })

  // Shell Set-Content without verification -> nudges!
  harness.emit('tools/result', { name: 'pwsh', arguments: { command: 'Set-Content app.js "const x = 1"' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 2 })
  assert.equal(steered.length, 2)
  harness.emit('agent/turn-stopping', { agent, turn: 2 })

  // Compound: mutate THEN pass verification -> clean stop, no nudge
  harness.emit('tools/result', { name: 'bash', arguments: { command: "sed -i 's/1/2/' app.js && node --test" }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 3 })
  assert.equal(steered.length, 2)

  // Compound: verify THEN mutate -> late mutation invalidates verification -> nudges!
  harness.emit('tools/result', { name: 'bash', arguments: { command: 'node --test && echo done > stamp.txt' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 4 })
  assert.equal(steered.length, 3)
})

test('stop-evidence message satisfies DSH UserMessage schema invariants', () => {
  assertValidDshUserMessage(createStopEvidenceMessage())
  const failedMsg = createStopEvidenceMessage({ verificationFailed: true })
  assertValidDshUserMessage(failedMsg)
  assert.match(failedMsg.content[0].text, /verification check failed/i)
})

test('stop-evidence message passes real @deepseek-ai/dsh-session checkSessionLog()', async (t) => {
  const msg = createStopEvidenceMessage()
  const sessionEvent = {
    type: 'user/message',
    seq: 0,
    time: Date.now(),
    data: msg,
    surfaceOp: 'append',
  }

  const explicitModule = process.env.DSH_SESSION_MODULE
  const requireReal = Boolean(explicitModule) || process.env.REQUIRE_DSH_SESSION === '1'
  const specifier = explicitModule || '@deepseek-ai/dsh-session'
  let sessionMod = null
  try {
    sessionMod = await import(specifier)
  } catch (err) {
    if (requireReal) {
      throw err
    }
    t.skip('@deepseek-ai/dsh-session not installed; set DSH_SESSION_MODULE or REQUIRE_DSH_SESSION=1 to run real checkSessionLog()')
    return
  }

  assert.equal(typeof sessionMod?.checkSessionLog, 'function', 'dsh-session must export checkSessionLog()')
  const sessionId = 'looppilot-regression-session'
  const result = sessionMod.checkSessionLog(
    sessionId,
    {
      version: sessionMod.SESSION_FORMAT_VERSION ?? 4,
      id: sessionId,
      createdAt: Date.now(),
      isSeeded: false,
    },
    [sessionEvent],
  )
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].data.role, 'user')
  assert.equal(result.events[0].data.source.kind, STOP_EVIDENCE_SOURCE_KIND)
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

  // Quoted strings mentioning high-risk commands must NOT falsely trigger approval
  for (const safeCmd of [
    'echo "git push origin main"',
    'git commit -m "avoid npm publish until verified"',
    '# git reset --hard',
  ]) {
    assert.deepEqual(
      await harness.runPreExecute({ name: 'bash', arguments: { command: safeCmd } }),
      { kind: 'allow' },
      `must NOT ask for quoted/commented command: ${safeCmd}`,
    )
  }
})

test('goal-bridge reads live ctx.goals.get(agent) across rounds, session resume, claimed rounds, and isolates agents', () => {
  const harness = createMockCtx()
  const liveGoals = new Map()
  harness.ctx.goals = {
    get(agent) {
      if (agent.id === 'dead-agent') {
        throw new Error('agent is not live in this registry')
      }
      return liveGoals.get(agent.id)
    },
  }

  registerGoalBridge(harness.ctx, { goalBudgetBridge: true, budgetWarningRemaining: 2 })
  const section = harness.sections.get('looppilot:goal-budget')
  assert.ok(section)
  assert.equal(section.interpolate, false)

  const agentA = { id: 'a-live', session: { id: 'a-live' } }
  const agentB = { id: 'b-other', session: { id: 'b-other' } }

  // Resumed session with existing active Goal already at 8/10 (ZERO goal/changed events ever emitted)
  liveGoals.set('a-live', {
    id: 'goal-1',
    revision: 1,
    objective: 'Refactor billing',
    phase: 'active',
    roundsStarted: 8,
    maxGoalRounds: 10,
    activation: 'disarmed',
  })
  assert.match(section.text({ agent: agentA, session: agentA.session }), /8\/10 rounds started; 2 remaining/)
  assert.match(section.text({ agent: agentA, session: agentA.session }), /CHECKPOINT\.md/)
  // Agent B has no goal -> must stay silent (no cross-agent leakage)
  assert.equal(section.text({ agent: agentB, session: agentB.session }), '')

  // Non-live agent throwing from ctx.goals.get must not crash prompt assembly
  assert.equal(section.text({ agent: { id: 'dead-agent' } }), '')

  // Normal round progression: projection advances without goal/changed
  liveGoals.set('a-live', {
    id: 'goal-2',
    revision: 1,
    objective: 'Migrate storage',
    phase: 'active',
    roundsStarted: 7,
    maxGoalRounds: 10,
    activation: 'armed',
  })
  assert.equal(section.text({ agent: agentA }), '')

  // Step 1 of round 8: inbox claims round 8 before step() appends user/message to session
  harness.emit('agent/inbox/claimed', {
    agent: agentA,
    turn: 9,
    message: {
      id: 'm-round-8',
      role: 'user',
      content: [{ type: 'text', text: '<goal_round>...' }],
      source: { kind: 'goal', goalId: 'goal-2', revision: 1, round: 8 },
    },
  })
  assert.match(section.text({ agent: agentA }), /8\/10 rounds started; 2 remaining/)

  // Discarding the claimed round clears the pending round boost
  harness.emit('agent/inbox/discarded', {
    agent: agentA,
    message: { source: { kind: 'goal', goalId: 'goal-2', revision: 1, round: 8 } },
  })
  assert.equal(section.text({ agent: agentA }), '')

  // Round 9 committed in projection (still without any goal/changed event)
  liveGoals.set('a-live', {
    id: 'goal-2',
    revision: 1,
    objective: 'Migrate storage',
    phase: 'active',
    roundsStarted: 9,
    maxGoalRounds: 10,
    activation: 'armed',
  })
  assert.match(section.text({ agent: agentA }), /9\/10 rounds started; 1 remaining/)

  // Goal completed in projection -> clears immediately
  liveGoals.set('a-live', {
    id: 'goal-2',
    revision: 2,
    objective: 'Migrate storage',
    phase: 'complete',
    roundsStarted: 9,
    maxGoalRounds: 10,
    activation: 'disarmed',
  })
  assert.equal(section.text({ agent: agentA }), '')
})

test('goal-bridge falls back to session/event goal rounds and goal/changed when ctx.goals.get is absent', () => {
  const harness = createMockCtx()
  registerGoalBridge(harness.ctx, { goalBudgetBridge: true, budgetWarningRemaining: 2 })

  const section = harness.sections.get('looppilot:goal-budget')
  assert.ok(section)
  assert.equal(section.interpolate, false)
  assert.equal(section.text(), '')

  const session = { id: 'a3' }

  // Goal created at 0/10 rounds -> silent
  harness.emit('goal/changed', {
    agent: { id: 'a3' },
    change: {
      operation: 'create',
      goal: { id: 'g-3', revision: 1, objective: 'Refactor billing', phase: 'active', roundsStarted: 0, maxGoalRounds: 10 },
    },
  })
  assert.equal(section.text({ agent: { id: 'a3' } }), '')

  // Rounds advance via session/event user/message (kind: 'goal'), with NO goal/changed emitted
  harness.emit('session/event', session, {
    type: 'user/message',
    seq: 10,
    data: {
      id: 'u-7',
      role: 'user',
      content: [{ type: 'text', text: '<goal_round>' }],
      source: { kind: 'goal', goalId: 'g-3', revision: 1, round: 7 },
    },
  })
  assert.equal(section.text({ agent: { id: 'a3' } }), '')

  harness.emit('session/event', session, {
    type: 'user/message',
    seq: 14,
    data: {
      id: 'u-8',
      role: 'user',
      content: [{ type: 'text', text: '<goal_round>' }],
      source: { kind: 'goal', goalId: 'g-3', revision: 1, round: 8 },
    },
  })
  assert.match(section.text({ agent: { id: 'a3' } }), /8\/10 rounds started; 2 remaining/)
  assert.match(section.text(), /CHECKPOINT\.md/)

  // Goal completed -> clears immediately
  harness.emit('goal/changed', {
    agent: { id: 'a3' },
    change: {
      operation: 'complete',
      goal: { id: 'g-3', revision: 2, objective: 'Refactor billing', phase: 'complete', roundsStarted: 8, maxGoalRounds: 10 },
    },
  })
  assert.equal(section.text({ agent: { id: 'a3' } }), '')
  assert.equal(section.text(), '')
})

test('prompt sections defer until optional services are injected on a fresh start', () => {
  const listeners = new Map()
  const pending = []
  const sections = new Map()
  const ctx = {
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(handler)
      return () => {}
    },
    inject(deps, callback) {
      pending.push({ deps, callback })
      return () => {}
    },
  }

  registerRepeatFailureGuard(ctx, { repeatFailureMode: 'nudge', repeatFailureThreshold: 2 })
  registerGoalBridge(ctx, { goalBudgetBridge: true, budgetWarningRemaining: 2 })

  // Registration is deferred until Cordis reports the optional services active.
  assert.deepEqual(pending.map((entry) => entry.deps), [
    ['systemPrompt'],
    ['systemPrompt', 'goals'],
  ])
  assert.equal(sections.size, 0)

  const systemPrompt = {
    section(spec) {
      sections.set(spec.name, spec)
      return () => sections.delete(spec.name)
    },
  }
  const goals = {
    get() {
      return {
        id: 'g-fresh',
        revision: 1,
        objective: 'fresh startup probe',
        phase: 'active',
        roundsStarted: 8,
        maxGoalRounds: 10,
      }
    },
  }
  for (const { callback } of pending) {
    callback({ systemPrompt, goals, on: ctx.on, get(name) { return this[name] } })
  }

  assert.ok(sections.get('looppilot:repeat-failure'))
  assert.match(
    sections.get('looppilot:goal-budget').text({ agent: { id: 'fresh-agent' } }),
    /8\/10 rounds started; 2 remaining/,
  )
})

test('config.enabled: false disables all runtime guards (both static and Volatile hot-toggle)', async () => {
  let enabled = false
  const config = {
    enabled: { get: () => enabled },
    repeatFailureMode: 'strict',
    repeatFailureThreshold: 2,
    stopEvidenceMode: 'nudge',
    highRiskShellGuard: 'ask',
    goalBudgetBridge: true,
    budgetWarningRemaining: 2,
  }

  const harness = createMockCtx()
  harness.ctx.goals = {
    get() {
      return {
        id: 'g-en',
        revision: 1,
        objective: 'Check master switch',
        phase: 'active',
        roundsStarted: 9,
        maxGoalRounds: 10,
      }
    },
  }

  apply(harness.ctx, config)

  const steered = []
  const agent = { id: 'a-disabled', steer: (m) => steered.push(m) }
  const failExec = { name: 'bash', arguments: { command: 'pytest' }, agent }

  // With enabled = false, every guard must be completely inactive
  harness.emit('tools/result', failExec, { isError: true })
  harness.emit('tools/result', failExec, { isError: true })
  assert.equal(harness.sections.get('looppilot:repeat-failure').text({ agent }), '')
  assert.deepEqual(await harness.runPreExecute(failExec), { kind: 'allow' })

  harness.emit('tools/result', { name: 'edit', arguments: { path: 'a.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 1 })
  assert.equal(steered.length, 0)

  assert.deepEqual(
    await harness.runPreExecute({ name: 'bash', arguments: { command: 'git push origin main' } }),
    { kind: 'allow' },
  )
  assert.equal(harness.sections.get('looppilot:goal-budget').text({ agent }), '')

  // Hot-enabling via Volatile re-activates all guards immediately
  enabled = true
  assert.match(harness.sections.get('looppilot:goal-budget').text({ agent }), /9\/10 rounds started/)
  assert.equal(
    (await harness.runPreExecute({ name: 'bash', arguments: { command: 'git push origin main' } })).kind,
    'ask',
  )
  harness.emit('tools/result', { name: 'edit', arguments: { path: 'a.js' }, agent }, { isError: false })
  harness.emit('agent/turn-stopping', { agent, turn: 2 })
  assert.equal(steered.length, 1)
})

test('apply() degrades gracefully when optional services (systemPrompt, goals) are absent and disposes cleanly', () => {
  const harness = createMockCtx({ withSystemPrompt: false, withGoals: false })
  assert.doesNotThrow(() => apply(harness.ctx))
  assert.doesNotThrow(() => harness.disposeAll())
})
