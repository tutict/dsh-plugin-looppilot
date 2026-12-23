import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import plugin, { apply, inject, name } from '../src/index.js'
import {
  BUNDLED_SKILL_RANK,
  PROVIDER_NAME,
  RESOURCE_BASE,
  createLoopPilotSkillProvider,
  parseSkillMarkdown,
} from '../src/skill-provider.js'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const ASSETS_DIR = join(ROOT, 'assets', 'loop-pilot')

test('plugin exports expected Cordis metadata', () => {
  assert.equal(name, 'looppilot')
  assert.deepEqual(inject, ['skills'])
  assert.equal(typeof apply, 'function')
  assert.equal(plugin.name, 'looppilot')
})

test('upstream-pin.json matches synced 77-file LoopPilot v1.4.1 runtime payload with LF SKILL.md', () => {
  const pinPath = join(ASSETS_DIR, 'upstream-pin.json')
  assert.equal(existsSync(pinPath), true, 'assets/loop-pilot/upstream-pin.json must exist')
  const pin = JSON.parse(readFileSync(pinPath, 'utf8'))
  assert.equal(pin.version, '1.4.1')
  assert.equal(pin.ref, 'v1.4.1')
  assert.equal(pin.fileCount, 77)
  assert.match(pin.commit, /^[0-9a-f]{40}$/)

  const skillBytes = readFileSync(join(ASSETS_DIR, 'SKILL.md'))
  assert.equal(skillBytes.includes(13), false, 'SKILL.md must stay pure LF')
  const actualSha = createHash('sha256').update(skillBytes).digest('hex')
  assert.equal(actualSha, pin.skillSha256)
  assert.match(skillBytes.toString('utf8'), /docs\/host-capabilities\.md/, 'v1.4.1 SKILL.md must route host capability limits to docs/host-capabilities.md')

  // Key progressive-disclosure runtime docs must be present under resourceBase
  for (const rel of [
    'docs/protocol-constitution.md',
    'docs/host-capabilities.md',
    'docs/mode-selection-and-escalation.md',
    'docs/multi-agent-coordination.md',
    'docs/diagnosis-and-verification-methods.md',
    'docs/architecture-evolution-and-anti-decay.md',
    'docs/full-loop-quickstart.md',
    '.looppilot/ADR-TEMPLATE.md',
    'examples/full-loop-walkthrough.md',
  ]) {
    assert.equal(existsSync(join(ASSETS_DIR, rel)), true, `missing synced runtime doc: ${rel}`)
  }
  // Repository acceptance corpus and excluded historical docs must never be bundled
  for (const forbidden of [
    'tests',
    'evaluations',
    'scripts',
    'INSTALLATION-VALIDATION.md',
    'docs/project-closure.md',
    'docs/v1-migration.md',
  ]) {
    assert.equal(existsSync(join(ASSETS_DIR, forbidden)), false, `forbidden dev/historical path bundled: ${forbidden}`)
  }
})

test('skill provider lists loop-pilot and lp, resolves full SKILL.md body and directory resourceBase', async () => {
  const provider = createLoopPilotSkillProvider({ enabled: true, enableShortAlias: true })
  assert.equal(provider.name, PROVIDER_NAME)

  const candidates = await provider.list()
  assert.equal(candidates.length, 2)
  assert.equal(candidates[0].name, 'loop-pilot')
  assert.equal(candidates[0].rank, BUNDLED_SKILL_RANK)
  assert.equal(candidates[0].source, 'bundled')
  assert.deepEqual(candidates[0].invocation, { modelInvocable: true, userInvocable: true })
  assert.deepEqual(candidates[0].resourceBase, RESOURCE_BASE)

  assert.equal(candidates[1].name, 'lp')
  assert.deepEqual(candidates[1].invocation, { modelInvocable: false, userInvocable: true })

  const def = await provider.get(candidates[0])
  assert.ok(def)
  assert.equal(def.name, 'loop-pilot')
  assert.match(def.content, /^# LoopPilot/)
  assert.doesNotMatch(def.content, /^---\nname:/)
  assert.equal(def.resourceBase.kind, 'directory')
  assert.equal(existsSync(join(def.resourceBase.path, 'SKILL.md')), true)

  const aliasDef = await provider.get(candidates[1])
  assert.ok(aliasDef)
  assert.equal(aliasDef.name, 'lp')
  assert.equal(aliasDef.content, def.content)
})

test('volatile config toggles enabled and enableShortAlias and invalidates provider catalog', async () => {
  let enabledState = true
  let aliasState = false
  let invalidated = 0
  let registeredProvider = null
  const listeners = new Map()

  const fakeCtx = {
    skills: {
      registerProvider(factory) {
        registeredProvider = factory({
          signal: new AbortController().signal,
          invalidate() {
            invalidated += 1
          },
        })
        return () => {}
      },
    },
    on(event, handler) {
      listeners.set(event, handler)
      return () => listeners.delete(event)
    },
  }

  apply(fakeCtx, {
    enabled: { get: () => enabledState },
    enableShortAlias: { get: () => aliasState },
  })

  assert.ok(registeredProvider)
  assert.deepEqual((await registeredProvider.list()).map((c) => c.name), ['loop-pilot'])

  aliasState = true
  listeners.get('loader/volatile-update')?.()
  assert.equal(invalidated, 1)
  assert.deepEqual((await registeredProvider.list()).map((c) => c.name), ['loop-pilot', 'lp'])

  enabledState = false
  assert.deepEqual(await registeredProvider.list(), [])
  assert.equal(await registeredProvider.get({ locator: 'loop-pilot' }), undefined)
})

test('parseSkillMarkdown rejects missing frontmatter', () => {
  assert.throws(() => parseSkillMarkdown('# No frontmatter'), /missing valid YAML frontmatter/i)
})
