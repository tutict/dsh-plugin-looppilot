/**
 * Bundled LoopPilot SkillProvider for DeepSeek Harness (`ctx.skills`).
 *
 * Follows the official `packages/experimental/skill-badge` pattern:
 * synchronous provider registration via `ctx.skills.registerProvider()`,
 * exposing the synced 77-file pure-runtime payload via `resourceBase`.
 */
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const BUNDLED_SKILL_RANK = 600
export const PROVIDER_NAME = 'dsh-plugin-looppilot'

const ASSETS_ROOT_URL = new URL('../assets/loop-pilot/', import.meta.url)
const SKILL_FILE_URL = new URL('../assets/loop-pilot/SKILL.md', import.meta.url)
const ASSETS_ROOT_PATH = fileURLToPath(ASSETS_ROOT_URL)

export const RESOURCE_BASE = Object.freeze({
  kind: 'directory',
  path: ASSETS_ROOT_PATH,
})

const INVOCATION = Object.freeze({
  modelInvocable: true,
  userInvocable: true,
})

const SHORT_ALIAS_INVOCATION = Object.freeze({
  modelInvocable: false,
  userInvocable: true,
})

/**
 * Parse YAML frontmatter (`name`, `description`) and return the clean Markdown body.
 * @param {string} raw
 * @returns {{ name: string, description: string, body: string }}
 */
export function parseSkillMarkdown(raw) {
  const normalized = raw.replace(/\r\n/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) {
    throw new Error('Bundled LoopPilot SKILL.md is missing valid YAML frontmatter')
  }
  const [, frontmatter, body] = match
  let skillName = ''
  let description = ''
  for (const line of frontmatter.split('\n')) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (key === 'name') skillName = value
    else if (key === 'description') description = value
  }
  if (!skillName || !description) {
    throw new Error('Bundled LoopPilot SKILL.md frontmatter requires name and description')
  }
  return { name: skillName, description, body: body.trimStart() }
}

/**
 * Resolve a live config value whether plain or Cordis Volatile<T>.
 * @template T
 * @param {T | { get: () => T } | undefined} field
 * @param {T} fallback
 * @returns {T}
 */
export function readConfigValue(field, fallback) {
  if (field && typeof field === 'object' && typeof field.get === 'function') {
    const v = field.get()
    return v === undefined ? fallback : v
  }
  return field === undefined ? fallback : field
}

/**
 * Resolve the plugin-wide master enable switch (`config.enabled`, default `true`).
 * Honored by both the bundled SkillProvider and all runtime guards.
 * @param {object} [config]
 * @returns {boolean}
 */
export function isPluginEnabled(config) {
  return Boolean(readConfigValue(config?.enabled, true))
}

/**
 * Create the Cordis SkillProvider for LoopPilot.
 * @param {object} [config]
 */
export function createLoopPilotSkillProvider(config = {}) {
  const initial = parseSkillMarkdown(readFileSync(SKILL_FILE_URL, 'utf8'))

  const mainCandidate = Object.freeze({
    name: initial.name,
    description: initial.description,
    invocation: INVOCATION,
    provider: PROVIDER_NAME,
    source: 'bundled',
    resourceBase: RESOURCE_BASE,
    rank: BUNDLED_SKILL_RANK,
    locator: 'loop-pilot',
  })

  const shortAliasCandidate = Object.freeze({
    name: 'lp',
    description: 'Short explicit alias for the bundled LoopPilot protocol (/lp).',
    invocation: SHORT_ALIAS_INVOCATION,
    provider: PROVIDER_NAME,
    source: 'bundled',
    resourceBase: RESOURCE_BASE,
    rank: BUNDLED_SKILL_RANK,
    locator: 'lp',
  })

  return Object.freeze({
    name: PROVIDER_NAME,
    async list() {
      const enabled = Boolean(readConfigValue(config.enabled, true))
      if (!enabled) return []
      const includeAlias = Boolean(readConfigValue(config.enableShortAlias, true))
      return includeAlias ? [mainCandidate, shortAliasCandidate] : [mainCandidate]
    },
    async get(candidate) {
      const enabled = Boolean(readConfigValue(config.enabled, true))
      if (!enabled) return undefined
      if (!candidate || (candidate.locator !== 'loop-pilot' && candidate.locator !== 'lp')) {
        return undefined
      }
      if (candidate.locator === 'lp' && !readConfigValue(config.enableShortAlias, true)) {
        return undefined
      }
      const parsed = parseSkillMarkdown(await readFile(SKILL_FILE_URL, 'utf8'))
      const target = candidate.locator === 'lp' ? shortAliasCandidate : mainCandidate
      return {
        name: target.name,
        description: target.description,
        invocation: target.invocation,
        provider: PROVIDER_NAME,
        source: 'bundled',
        resourceBase: RESOURCE_BASE,
        content: parsed.body,
      }
    },
  })
}

/**
 * Register the LoopPilot bundled skill provider on `ctx.skills`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerLoopPilotSkill(ctx, config = {}) {
  const provider = createLoopPilotSkillProvider(config)
  let controlRef = null
  const dispose = ctx.skills.registerProvider((control) => {
    controlRef = control ?? null
    return provider
  })

  if (typeof ctx.on === 'function') {
    ctx.on('loader/volatile-update', () => {
      controlRef?.invalidate?.()
    })
  }

  return dispose
}
