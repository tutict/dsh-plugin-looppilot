/**
 * LoopPilot Guard 3 — High-Risk Authority Boundary Guard.
 *
 * Enforces LoopPilot's action-specific authority boundary: local, reversible
 * edits and checks run freely, while irreversible or outward-facing shell
 * commands (push, release, publish, deploy, hard reset, destructive clean)
 * explicitly escalate to DSH's native `ctx.approval` via `{ kind: 'ask' }`.
 */
import { readConfigValue } from '../skill-provider.js'

const SHELL_TOOL_RE = /^(?:bash|shell|pwsh|powershell|terminal|exec|run_command|command)$/i

const HIGH_RISK_RULES = [
  {
    id: 'git-push',
    pattern: /\bgit\s+(?:-[A-Za-z]\s+\S+\s+)*push\b/i,
    en: 'LoopPilot authority guard: `git push` publishes changes to a remote repository and requires explicit approval.',
    zh: 'LoopPilot 权限守卫：`git push` 会推送改动到远端仓库，需要明确授权确认。',
  },
  {
    id: 'git-reset-hard',
    pattern: /\bgit\s+(?:-[A-Za-z]\s+\S+\s+)*reset\s+--hard\b/i,
    en: 'LoopPilot authority guard: `git reset --hard` discards uncommitted changes irreversibly.',
    zh: 'LoopPilot 权限守卫：`git reset --hard` 会不可逆地丢弃未提交改动。',
  },
  {
    id: 'git-clean-force',
    pattern: /\bgit\s+(?:-[A-Za-z]\s+\S+\s+)*clean\s+[^\n]*-[A-Za-z]*f/i,
    en: 'LoopPilot authority guard: `git clean -f` permanently deletes untracked files.',
    zh: 'LoopPilot 权限守卫：`git clean -f` 会永久删除未追踪文件。',
  },
  {
    id: 'gh-release-create',
    pattern: /\bgh\s+release\s+(?:create|delete)\b/i,
    en: 'LoopPilot authority guard: publishing or deleting a GitHub Release requires explicit release authorization.',
    zh: 'LoopPilot 权限守卫：创建或删除 GitHub Release 属于外部发布操作，需要单独授权。',
  },
  {
    id: 'pkg-publish',
    pattern: /\b(?:npm|pnpm|yarn|cargo|twine)\s+(?:publish|upload)\b/i,
    en: 'LoopPilot authority guard: publishing a package to a registry is an irreversible external release.',
    zh: 'LoopPilot 权限守卫：向公共或私有注册表发布包属于不可逆外部操作，需要明确授权。',
  },
]

function extractShellCommand(exec) {
  const toolName = String(exec?.name ?? '')
  if (!SHELL_TOOL_RE.test(toolName)) return ''
  const args = exec?.arguments
  if (typeof args === 'string') return args
  if (args && typeof args === 'object') {
    for (const key of ['command', 'cmd', 'script', 'input']) {
      if (typeof args[key] === 'string') return args[key]
    }
  }
  return ''
}

export function matchHighRiskCommand(command) {
  if (!command) return null
  for (const rule of HIGH_RISK_RULES) {
    if (rule.pattern.test(command)) return rule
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
