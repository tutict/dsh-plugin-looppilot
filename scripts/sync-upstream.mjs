#!/usr/bin/env node
/**
 * Sync the official pure-runtime LoopPilot payload (distribution/managed-files.txt)
 * from a pinned Git ref into assets/loop-pilot/ and write upstream-pin.json.
 *
 * Usage:
 *   node scripts/sync-upstream.mjs [--repo ../LoopPilot] [--ref v1.3.2]
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = resolve(__dirname, '..')
const DEST_DIR = join(PLUGIN_ROOT, 'assets', 'loop-pilot')

function parseArgs(argv) {
  let repo = resolve(PLUGIN_ROOT, '..', 'LoopPilot')
  let ref = 'v1.3.2'
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo' && argv[i + 1]) {
      repo = resolve(argv[++i])
    } else if (argv[i] === '--ref' && argv[i + 1]) {
      ref = argv[++i]
    }
  }
  return { repo, ref }
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function walkFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFiles(full))
    } else if (entry.isFile()) {
      out.push(full)
    }
  }
  return out
}

function normalizeLfIfText(buf) {
  if (buf.includes(0)) return buf
  const text = buf.toString('utf8')
  return Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8')
}

function main() {
  const { repo, ref } = parseArgs(process.argv.slice(2))
  const commit = execFileSync('git', ['-C', repo, 'rev-parse', `${ref}^{commit}`], { encoding: 'utf8' }).trim()
  const manifestRaw = execFileSync('git', ['-C', repo, 'show', `${commit}:distribution/managed-files.txt`], { encoding: 'utf8' })
  const version = execFileSync('git', ['-C', repo, 'show', `${commit}:distribution/version.txt`], { encoding: 'utf8' }).trim()

  const entries = manifestRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))

  const tempDir = mkdtempSync(join(tmpdir(), 'dsh-lp-sync-'))
  try {
    const zipPath = join(tempDir, 'upstream.zip')
    execFileSync('git', ['-C', repo, 'archive', '--format=zip', '-o', zipPath, commit])

    const extractDir = join(tempDir, 'src')
    mkdirSync(extractDir, { recursive: true })
    if (process.platform === 'win32') {
      execFileSync('powershell.exe', [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
      ])
    } else {
      execFileSync('unzip', ['-q', zipPath, '-d', extractDir])
    }

    rmSync(DEST_DIR, { recursive: true, force: true })
    mkdirSync(DEST_DIR, { recursive: true })

    const copied = []
    for (const entry of entries) {
      const srcPath = join(extractDir, entry)
      const st = statSync(srcPath)
      if (st.isDirectory()) {
        for (const file of walkFiles(srcPath)) {
          const rel = relative(extractDir, file).split('\\').join('/')
          const dst = join(DEST_DIR, rel)
          mkdirSync(dirname(dst), { recursive: true })
          const content = normalizeLfIfText(readFileSync(file))
          writeFileSync(dst, content)
          copied.push({ rel, bytes: content.length, sha256: sha256(content) })
        }
      } else if (st.isFile()) {
        const rel = entry.split('\\').join('/')
        const dst = join(DEST_DIR, rel)
        mkdirSync(dirname(dst), { recursive: true })
        const content = normalizeLfIfText(readFileSync(srcPath))
        writeFileSync(dst, content)
        copied.push({ rel, bytes: content.length, sha256: sha256(content) })
      }
    }

    copied.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
    const skillRaw = readFileSync(join(DEST_DIR, 'SKILL.md'))
    if (skillRaw.includes(13)) {
      throw new Error('Synced SKILL.md contains CR bytes')
    }
    const payloadDigestInput = copied.map((item) => `${item.rel}|${item.sha256}\n`).join('')
    const pin = {
      upstreamRepository: 'https://github.com/tutict/LoopPilot',
      ref,
      version,
      commit,
      fileCount: copied.length,
      skillSha256: sha256(skillRaw),
      payloadSha256: sha256(Buffer.from(payloadDigestInput, 'utf8')),
    }
    writeFileSync(join(DEST_DIR, 'upstream-pin.json'), JSON.stringify(pin, null, 2) + '\n', 'utf8')
    console.log(`Synced LoopPilot ${version} (${ref} @ ${commit.slice(0, 7)}): ${copied.length} files, SKILL.md sha256=${pin.skillSha256}`)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

main()
