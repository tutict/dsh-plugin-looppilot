/**
 * Lightweight zero-dependency shell command tokenizer and classifier shared by
 * LoopPilot runtime guards.
 *
 * Avoids naive whole-string regex matching (which falsely matches quoted text
 * such as `echo "npm test"` or `git commit -m "git push"`) by respecting quotes,
 * comments, redirections, and segment boundaries across bash and PowerShell.
 */

export const SHELL_TOOL_RE = /^(?:bash|shell|pwsh|powershell|terminal|exec|run_command|command)$/i

const EXPLICIT_MUTATING_TOOL_RE =
  /^(?:write|edit|patch|fs_write|fs_edit|file_write|file_edit|create_file|apply_patch|multi_edit|delete_file|remove_file|move_file|rename_file|mkdir)$/i

const STR_REPLACE_EDITOR_RE = /^str_replace_editor$/i

const ENV_ASSIGN_RE = /^(?:[A-Za-z_][A-Za-z0-9_]*=|\$env:[A-Za-z_][A-Za-z0-9_]*=)/i

const SIMPLE_WRAPPERS = new Set(['env', 'command', 'time', 'npx', 'pnpx', 'bunx', 'call', '&'])

const DIRECT_VERIFY_RUNNERS = new Set([
  'pytest',
  'vitest',
  'jest',
  'mocha',
  'ava',
  'tap',
  'phpunit',
  'rspec',
  'ctest',
  'tsc',
  'mypy',
  'pyright',
  'basedpyright',
  'ruff',
  'eslint',
  'oxlint',
  'biome',
  'flake8',
  'pylint',
  'shellcheck',
  'hadolint',
  'golangci-lint',
  'clippy',
  'rubocop',
  'phpstan',
  'psalm',
  'stylelint',
  'yamllint',
])

const VERIFY_SCRIPT_NAME_RE =
  /^(?:test|tests|lint|build|check|typecheck|type-check|verify|ci|validate)(?:[:_-].*)?$/i

const PYTHON_VERIFY_MODULES = new Set([
  'pytest',
  'unittest',
  'mypy',
  'pyright',
  'ruff',
  'flake8',
  'pylint',
  'py_compile',
  'compileall',
])

const MUTATING_SHELL_COMMANDS = new Set([
  // PowerShell file mutation cmdlets & standard aliases
  'set-content',
  'add-content',
  'out-file',
  'new-item',
  'remove-item',
  'move-item',
  'copy-item',
  'rename-item',
  'clear-content',
  'sc',
  'ac',
  'ni',
  'ri',
  'mi',
  'cpi',
  'rni',
  'clc',
  // POSIX / cross-platform file mutators
  'tee',
  'mv',
  'cp',
  'rm',
  'mkdir',
  'rmdir',
  'touch',
  'truncate',
  'patch',
  'install',
  'ln',
  'chmod',
  'chown',
])

const GIT_MUTATING_SUBCOMMANDS = new Set([
  'apply',
  'restore',
  'mv',
  'rm',
  'clean',
  'reset',
  'revert',
  'cherry-pick',
  'merge',
  'rebase',
])

const NULL_REDIR_TARGETS = new Set(['/dev/null', '$null', 'nul', 'null', '&1', '&2'])

const REDIR_OP_RE = /^(?:[012&]?>>?)$/

/**
 * Extract the command string from a shell tool execution, or `''` for non-shell tools.
 * @param {any} exec
 * @returns {string}
 */
export function extractShellCommand(exec) {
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

/**
 * Normalize an executable token to its lowercase basename without `.exe`/`.cmd`/`.bat`/`.ps1`.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeExecutableName(raw) {
  const cleaned = String(raw ?? '').trim().replace(/^['"]|['"]$/g, '')
  const parts = cleaned.split(/[\\/]/)
  const base = (parts[parts.length - 1] ?? '').toLowerCase()
  return base.replace(/\.(?:exe|cmd|bat|ps1|sh)$/i, '')
}

/**
 * Tokenize a shell command string into top-level command segments while respecting
 * single quotes, double quotes, escape sequences, `#` comments, and redirections.
 *
 * Each token has `{ value: string, quoted: boolean, op?: boolean }`.
 * @param {string} command
 * @returns {Array<Array<{ value: string, quoted: boolean, op?: boolean }>>}
 */
export function tokenizeShellSegments(command) {
  if (!command || typeof command !== 'string') return []
  const segments = []
  let current = []
  let buf = ''
  let inToken = false
  let tokenQuoted = false
  let quote = null // "'" | '"' | null

  const flushToken = () => {
    if (!inToken) return
    current.push({ value: buf, quoted: tokenQuoted })
    buf = ''
    inToken = false
    tokenQuoted = false
  }

  const flushSegment = () => {
    flushToken()
    if (current.length > 0) {
      segments.push(current)
      current = []
    }
  }

  const len = command.length
  for (let i = 0; i < len; i++) {
    const ch = command[i]
    const next = i + 1 < len ? command[i + 1] : ''

    if (quote === "'") {
      if (ch === "'") {
        quote = null
      } else {
        buf += ch
      }
      continue
    }

    if (quote === '"') {
      if ((ch === '\\' || ch === '`') && (next === '"' || next === '\\' || next === '`' || next === '$')) {
        buf += next
        i += 1
        continue
      }
      if (ch === '"') {
        quote = null
      } else {
        buf += ch
      }
      continue
    }

    // Outside quotes
    if (ch === "'" || ch === '"') {
      quote = ch
      inToken = true
      tokenQuoted = true
      continue
    }

    if (ch === '#' && !inToken) {
      // Comment until newline
      while (i < len && command[i] !== '\n') i += 1
      flushSegment()
      continue
    }

    if (ch === '\\' && next === '\n') {
      i += 1
      continue
    }

    if (ch === '\r') continue
    if (ch === '\n' || ch === ';') {
      flushSegment()
      continue
    }

    if (ch === '&' && next === '&') {
      flushSegment()
      i += 1
      continue
    }

    if (ch === '|' && next === '|') {
      flushSegment()
      i += 1
      continue
    }

    if (ch === '|') {
      flushSegment()
      continue
    }

    // Output redirections: >, >>, 1>, 1>>, 2>, 2>>, &>, &>>
    if ((ch === '>' || ((ch === '1' || ch === '2' || ch === '&') && !inToken && next === '>'))) {
      flushToken()
      let op = ch
      if (ch !== '>') {
        op += '>'
        i += 1
      }
      if (i + 1 < len && command[i + 1] === '>') {
        op += '>'
        i += 1
      }
      current.push({ value: op, quoted: false, op: true })
      continue
    }

    if (ch === ' ' || ch === '\t') {
      flushToken()
      continue
    }

    inToken = true
    buf += ch
  }

  flushSegment()
  return segments
}

/**
 * Strip redirection pairs (`> target`) and return only command/argument tokens.
 * @param {Array<{ value: string, quoted: boolean, op?: boolean }>} tokens
 */
function stripRedirectionTokens(tokens) {
  const result = []
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok.op && REDIR_OP_RE.test(tok.value)) {
      // Skip redirection operator and its target token (if any)
      if (i + 1 < tokens.length && !tokens[i + 1].op) {
        i += 1
      }
      continue
    }
    result.push(tok)
  }
  return result
}

/**
 * Strip leading env assignments and transparent command wrappers (e.g. `CI=1`,
 * `npx`, `env`, `time`, `timeout 30`, `uv run`, `cross-env FOO=1`).
 * @param {Array<{ value: string, quoted: boolean, op?: boolean }>} rawTokens
 */
export function stripCommandWrappers(rawTokens) {
  const tokens = stripRedirectionTokens(rawTokens)
  let idx = 0

  while (idx < tokens.length) {
    const tok = tokens[idx]
    if (!tok.quoted && ENV_ASSIGN_RE.test(tok.value)) {
      idx += 1
      continue
    }
    const name = normalizeExecutableName(tok.value)
    if (SIMPLE_WRAPPERS.has(name)) {
      idx += 1
      continue
    }
    if (name === 'cross-env') {
      idx += 1
      while (idx < tokens.length && !tokens[idx].quoted && ENV_ASSIGN_RE.test(tokens[idx].value)) {
        idx += 1
      }
      continue
    }
    if (name === 'timeout' || name === 'gtimeout') {
      idx += 1
      while (idx < tokens.length && tokens[idx].value.startsWith('-')) {
        const flag = tokens[idx].value
        idx += 1
        if ((flag === '-k' || flag === '-s' || flag === '--kill-after' || flag === '--signal') && idx < tokens.length) {
          idx += 1
        }
      }
      // Duration argument
      if (idx < tokens.length) idx += 1
      continue
    }
    if ((name === 'uv' || name === 'poetry' || name === 'pipenv' || name === 'pdm') && idx + 1 < tokens.length) {
      if (tokens[idx + 1].value.toLowerCase() === 'run') {
        idx += 2
        continue
      }
    }
    if (name === 'bundle' && idx + 1 < tokens.length && tokens[idx + 1].value.toLowerCase() === 'exec') {
      idx += 2
      continue
    }
    break
  }

  return tokens.slice(idx)
}

/**
 * Skip global `git` options (such as `-C <dir>`, `-c <k=v>`, `--git-dir=...`)
 * and return `{ subcommand, rest }`.
 * @param {Array<{ value: string, quoted: boolean }>} tokens
 */
export function parseGitCommand(tokens) {
  let idx = 1
  while (idx < tokens.length) {
    const val = tokens[idx].value
    if (!val.startsWith('-')) break
    idx += 1
    if (
      (val === '-C' || val === '-c' || val === '--git-dir' || val === '--work-tree' || val === '--namespace') &&
      idx < tokens.length
    ) {
      idx += 1
    }
  }
  const subcommand = idx < tokens.length ? tokens[idx].value.toLowerCase() : ''
  return { subcommand, rest: tokens.slice(idx + 1) }
}

/**
 * Determine whether a single tokenized shell segment invokes a verification/check command.
 * @param {Array<{ value: string, quoted: boolean, op?: boolean }>} rawTokens
 * @returns {boolean}
 */
export function isVerificationSegment(rawTokens) {
  const tokens = stripCommandWrappers(rawTokens)
  if (tokens.length === 0) return false

  const head = normalizeExecutableName(tokens[0].value)
  const sub = tokens[1]?.value?.toLowerCase() ?? ''
  const arg2 = tokens[2]?.value?.toLowerCase() ?? ''

  if (DIRECT_VERIFY_RUNNERS.has(head)) return true

  if (head === 'node') {
    return tokens.slice(1).some((t) => t.value === '--test')
  }

  if (head === 'deno') {
    return sub === 'test' || sub === 'check' || sub === 'lint'
  }

  if (head === 'bun') {
    if (sub === 'test') return true
    if (sub === 'run' && VERIFY_SCRIPT_NAME_RE.test(arg2)) return true
    return false
  }

  if (head === 'npm' || head === 'pnpm' || head === 'yarn') {
    if (
      sub === 'test' ||
      sub === 't' ||
      sub === 'tst' ||
      sub === 'check' ||
      sub === 'lint' ||
      sub === 'typecheck' ||
      sub === 'build' ||
      sub === 'verify'
    ) {
      return true
    }
    if ((sub === 'run' || sub === 'run-script') && VERIFY_SCRIPT_NAME_RE.test(arg2)) {
      return true
    }
    if (sub === 'exec' && tokens.length > 2) {
      return isVerificationSegment(tokens.slice(2))
    }
    return false
  }

  if (head === 'python' || head === 'python3' || head === 'py') {
    if (sub === '-m' && PYTHON_VERIFY_MODULES.has(arg2)) return true
    if (/(?:^|[\\/])(?:validate\.py|test_[^\\/]+\.py|[^\\/]+_test\.py)$/i.test(sub)) return true
    return false
  }

  if (head === 'cargo') {
    return sub === 'test' || sub === 'check' || sub === 'clippy' || sub === 'build' || sub === 'nextest'
  }

  if (head === 'go') {
    return sub === 'test' || sub === 'vet' || sub === 'build'
  }

  if (head === 'mvn' || head === 'mvnw') {
    return tokens.slice(1).some((t) => /^(?:test|verify|compile|check|test-compile)$/i.test(t.value))
  }

  if (head === 'gradle' || head === 'gradlew') {
    return tokens.slice(1).some((t) => /^(?:test|check|build|compilejava|compilekotlin)$/i.test(t.value))
  }

  if (head === 'dotnet') {
    return sub === 'test' || sub === 'build'
  }

  if (head === 'make' || head === 'just') {
    return tokens.slice(1).some((t) => !t.value.startsWith('-') && VERIFY_SCRIPT_NAME_RE.test(t.value))
  }

  if (head === 'git') {
    const { subcommand, rest } = parseGitCommand(tokens)
    return subcommand === 'diff' && rest.some((t) => t.value === '--check')
  }

  return false
}

/**
 * Determine whether a single tokenized shell segment mutates files on disk.
 * @param {Array<{ value: string, quoted: boolean, op?: boolean }>} rawTokens
 * @returns {boolean}
 */
export function isMutatingShellSegment(rawTokens) {
  // 1. Check unquoted output redirections to non-null targets
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i]
    if (!tok.op || !REDIR_OP_RE.test(tok.value)) continue
    // stderr-only redirection `2>file` is usually log capture, unless explicitly redirecting stdout/all
    const target = rawTokens[i + 1]?.value?.toLowerCase() ?? ''
    if (!target || NULL_REDIR_TARGETS.has(target)) continue
    if (tok.value.startsWith('2>')) continue
    return true
  }

  const tokens = stripCommandWrappers(rawTokens)
  if (tokens.length === 0) return false
  const head = normalizeExecutableName(tokens[0].value)

  if (MUTATING_SHELL_COMMANDS.has(head)) return true

  // In-place sed / perl edits
  if (head === 'sed' || head === 'perl') {
    for (const tok of tokens.slice(1)) {
      if (tok.value === '--') break
      if (tok.value === '--in-place' || tok.value.startsWith('--in-place=')) return true
      if (/^-[A-Za-z]*i/.test(tok.value)) return true
    }
    return false
  }

  if (head === 'dd') {
    return tokens.slice(1).some((t) => /^of=(?!\/dev\/null$)/i.test(t.value))
  }

  if (head === 'git') {
    const { subcommand, rest } = parseGitCommand(tokens)
    if (GIT_MUTATING_SUBCOMMANDS.has(subcommand)) return true
    if (subcommand === 'checkout' && rest.some((t) => t.value === '--')) return true
    if (subcommand === 'stash') {
      const action = rest[0]?.value?.toLowerCase() ?? ''
      return action === 'pop' || action === 'apply' || action === 'drop' || action === 'push' || action === ''
    }
    return false
  }

  return false
}

/**
 * Analyze a full shell command string across all segments in execution order.
 * @param {string} command
 * @returns {{ mutated: boolean, verified: boolean, endedWithVerification: boolean }}
 */
export function analyzeShellCommand(command) {
  const segments = tokenizeShellSegments(command)
  let mutated = false
  let verified = false
  let endedWithVerification = false

  for (const seg of segments) {
    const segMutates = isMutatingShellSegment(seg)
    const segVerifies = isVerificationSegment(seg)
    if (segMutates) {
      mutated = true
      endedWithVerification = false
    }
    if (segVerifies) {
      verified = true
      if (!segMutates) {
        endedWithVerification = true
      }
    }
  }

  return { mutated, verified, endedWithVerification }
}

/**
 * Determine whether a tool execution mutates files on disk (including DSH's
 * `write`, `edit`, `apply_patch`, `str_replace_editor` non-`view` commands, and
 * mutating shell commands).
 * @param {any} exec
 * @returns {boolean}
 */
export function isMutatingTool(exec) {
  const toolName = String(exec?.name ?? '')
  if (EXPLICIT_MUTATING_TOOL_RE.test(toolName)) return true
  if (STR_REPLACE_EDITOR_RE.test(toolName)) {
    const cmd = exec?.arguments?.command
    if (typeof cmd === 'string' && cmd.trim().toLowerCase() === 'view') {
      return false
    }
    return true
  }
  if (SHELL_TOOL_RE.test(toolName)) {
    return analyzeShellCommand(extractShellCommand(exec)).mutated
  }
  return false
}
