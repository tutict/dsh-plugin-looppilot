/**
 * LoopPilot Guard 3 — High-Risk Authority Boundary Guard.
 *
 * Enforces LoopPilot's action-specific authority boundary: local, reversible
 * edits and checks run freely, while irreversible or outward-facing shell
 * commands (push, release, publish, deploy, hard reset, destructive clean)
 * explicitly escalate to DSH's native `ctx.approval` via `{ kind: 'ask' }`.
 */
import { isPluginEnabled, readConfigValue } from '../skill-provider.js'
import {
  extractShellCommand,
  normalizeExecutableName,
  parseGitCommand,
  stripCommandWrappers,
  tokenizeShellSegments,
} from './shell-analysis.js'

const HIGH_RISK_RULES = {
  gitPush: {
    id: 'git-push',
    en: 'LoopPilot authority guard: `git push` publishes changes to a remote repository and requires explicit approval.',
    zh: 'LoopPilot 权限守卫：`git push` 会推送改动到远端仓库，需要明确授权确认。',
  },
  gitResetHard: {
    id: 'git-reset-hard',
    en: 'LoopPilot authority guard: `git reset --hard` discards uncommitted changes irreversibly.',
    zh: 'LoopPilot 权限守卫：`git reset --hard` 会不可逆地丢弃未提交改动。',
  },
  gitCleanForce: {
    id: 'git-clean-force',
    en: 'LoopPilot authority guard: `git clean -f` permanently deletes untracked files.',
    zh: 'LoopPilot 权限守卫：`git clean -f` 会永久删除未追踪文件。',
  },
  ghRelease: {
    id: 'gh-release-create',
    en: 'LoopPilot authority guard: publishing or deleting a GitHub Release requires explicit release authorization.',
    zh: 'LoopPilot 权限守卫：创建或删除 GitHub Release 属于外部发布操作，需要单独授权。',
  },
  pkgPublish: {
    id: 'pkg-publish',
    en: 'LoopPilot authority guard: publishing a package to a registry is an irreversible external release.',
    zh: 'LoopPilot 权限守卫：向公共或私有注册表发布包属于不可逆外部操作，需要明确授权。',
  },
}

const PKG_PUBLISH_TOOLS = new Set(['npm', 'pnpm', 'yarn', 'cargo', 'twine'])

function matchHighRiskSegment(rawTokens) {
  const tokens = stripCommandWrappers(rawTokens)
  if (tokens.length === 0) return null
  const head = normalizeExecutableName(tokens[0].value)

  if (head === 'git') {
    const { subcommand, rest } = parseGitCommand(tokens)
    if (subcommand === 'push') return HIGH_RISK_RULES.gitPush
    if (subcommand === 'reset' && rest.some((t) => t.value === '--hard')) {
      return HIGH_RISK_RULES.gitResetHard
    }
    if (
      subcommand === 'clean' &&
      rest.some((t) => t.value === '--force' || /^-[A-Za-z]*f/.test(t.value))
    ) {
      return HIGH_RISK_RULES.gitCleanForce
    }
    return null
  }

  if (head === 'gh') {
    const sub1 = tokens[1]?.value?.toLowerCase() ?? ''
    const sub2 = tokens[2]?.value?.toLowerCase() ?? ''
    if (sub1 === 'release' && (sub2 === 'create' || sub2 === 'delete')) {
      return HIGH_RISK_RULES.ghRelease
    }
    return null
  }

  if (PKG_PUBLISH_TOOLS.has(head)) {
    const sub = tokens[1]?.value?.toLowerCase() ?? ''
    if (sub === 'publish' || sub === 'upload') {
      return HIGH_RISK_RULES.pkgPublish
    }
    return null
  }

  return null
}

export function matchHighRiskCommand(command) {
  if (!command) return null
  for (const segment of tokenizeShellSegments(command)) {
    const matched = matchHighRiskSegment(segment)
    if (matched) return matched
  }
  return null
}

/**
 * Register the high-risk shell authority guard on `ctx`.
 * @param {any} ctx
 * @param {object} [config]
 */
export function registerAuthorityHintGuard(ctx, config = {}) {
  if (typeof ctx.on !== 'function') return () => {}

  const offPre = ctx.on('tools/pre-execute', async (exec, next) => {
    if (!isPluginEnabled(config)) {
      return next()
    }
    const mode = readConfigValue(config.highRiskShellGuard, 'ask')
    if (mode === 'off') {
      return next()
    }
    const command = extractShellCommand(exec)
    const matched = matchHighRiskCommand(command)
    if (!matched) {
      return next()
    }
    if (mode === 'deny') {
      return {
        kind: 'deny',
        reason: matched.en,
      }
    }
    return {
      kind: 'ask',
      reason: matched.en,
      displayReason: {
        en: matched.en,
        zh: matched.zh,
      },
    }
  })

  return typeof offPre === 'function' ? offPre : () => {}
}
