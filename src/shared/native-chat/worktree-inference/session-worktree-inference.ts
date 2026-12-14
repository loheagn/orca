import type { NativeChatMessage } from '../native-chat-types'
import {
  isPlainRecord,
  type SessionWorktreeInferenceTurn
} from './session-worktree-inference-types'

export {
  DEFAULT_OPENROUTER_WORKTREE_MODEL,
  parseOpenRouterWorktreeResponse,
  type OpenRouterWorktreeConfig,
  type SessionWorktreeCandidate,
  type SessionWorktreeCandidateKind,
  type SessionWorktreeInferenceRequest,
  type SessionWorktreeInferenceResult,
  type SessionWorktreeInferenceTurn
} from './session-worktree-inference-types'

const MAX_TURN_TEXT_CHARS = 700
const MAX_TOTAL_DIGEST_CHARS = 10_000
const MAX_CANDIDATE_PATHS = 30
const HEAD_USER_TURNS = 2

const IGNORED_PATH_SEGMENTS = [
  '/tmp/',
  '/private/tmp/',
  '/var/folders/',
  '/.claude/',
  '/.codex/',
  '/.orca/',
  '/node_modules/',
  '\\AppData\\Local\\Temp\\'
]

const IGNORED_SYSTEM_PREFIXES = [
  '/dev',
  '/bin',
  '/sbin',
  '/usr',
  '/etc',
  '/proc',
  '/sys',
  '/system',
  '/library',
  '/applications',
  '/opt/homebrew',
  '/private/var',
  '/var/run',
  '/var/log'
]

const PATH_INPUT_KEYS = ['file_path', 'filePath', 'path', 'workdir', 'cwd', 'directory', 'dir']

function normalizeSeparators(value: string): string {
  return value.replace(/\\/g, '/')
}

function isAbsolutePathLike(value: string): boolean {
  return value.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(value)
}

function joinWithWorkspace(workspacePath: string | undefined, relativePath: string): string | null {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/\/+$/, '')
  if (!cleaned || cleaned.startsWith('~') || cleaned.startsWith('..') || !workspacePath) {
    return null
  }
  const sep = workspacePath.includes('\\') && !workspacePath.includes('/') ? '\\' : '/'
  const trimmedBase = workspacePath.replace(/[\\/]+$/, '')
  const normalizedRel = sep === '\\' ? cleaned.replace(/\//g, '\\') : cleaned.replace(/\\/g, '/')
  return `${trimmedBase}${sep}${normalizedRel}`
}

function sanitizeExtractedPath(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^[`'"([{<]+/, '')
    .replace(/[`'"\])}>.,;:!?]+$/, '')
  if (cleaned.length < 2 || cleaned.length > 400) {
    return null
  }
  if (/^https?:\/\//i.test(cleaned) || cleaned.includes('://') || cleaned.includes('$')) {
    return null
  }
  const forward = normalizeSeparators(cleaned)
  const lower = forward.toLowerCase()
  if (IGNORED_PATH_SEGMENTS.some((segment) => forward.includes(segment))) {
    return null
  }
  if (
    IGNORED_SYSTEM_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`))
  ) {
    return null
  }
  return cleaned.replace(/[\\/]+$/, '') || cleaned
}

function isInterestingRelativePath(value: string): boolean {
  const normalized = normalizeSeparators(value).replace(/^\.\//, '')
  if (!normalized || normalized.startsWith('-') || normalized.startsWith('$')) {
    return false
  }
  return /^(worktrees?|repos?|packages?|apps?|projects?)\/[^\s/]+/i.test(normalized)
}

function extractPathsFromText(text: string, workspacePath: string | undefined): string[] {
  const found: string[] = []
  const absRegex =
    /(?:^|[\s`'"([{:：=])((?:\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._@+-]+)+)|(?:[A-Za-z]:\\[^\s`'"()[\]{}<>]+))/g
  for (const match of text.matchAll(absRegex)) {
    const candidate = sanitizeExtractedPath(match[1] ?? '')
    if (candidate && isAbsolutePathLike(candidate)) {
      found.push(candidate)
    }
  }
  const cmdPathRegex =
    /\b(?:git\s+-C|go\s+-C|cd|git\s+worktree\s+add(?:\s+-[bB]\s+\S+)?)\s+(['"]?)([^\s'";|&)]+)\1/g
  for (const match of text.matchAll(cmdPathRegex)) {
    const raw = sanitizeExtractedPath(match[2] ?? '')
    if (!raw) {
      continue
    }
    if (isAbsolutePathLike(raw)) {
      found.push(raw)
    } else {
      const joined = joinWithWorkspace(workspacePath, raw)
      if (joined) {
        found.push(joined)
      }
    }
  }
  const relRegex =
    /(?:^|[\s`'"([{:：=])((?:\.\/)?(?:worktrees?|repos?)\/[A-Za-z0-9._@+-]+(?:\/[A-Za-z0-9._@+-]+)*)/gi
  for (const match of text.matchAll(relRegex)) {
    const raw = sanitizeExtractedPath(match[1] ?? '')
    if (raw && !isAbsolutePathLike(raw) && isInterestingRelativePath(raw)) {
      const joined = joinWithWorkspace(workspacePath, raw)
      if (joined) {
        found.push(joined)
      }
    }
  }
  return found
}

function summarizeToolCall(
  name: string,
  input: unknown,
  workspacePath: string | undefined
): { summary: string | null; paths: string[] } {
  const paths: string[] = []
  if (!isPlainRecord(input)) {
    return { summary: null, paths }
  }
  const parts: string[] = []
  for (const key of PATH_INPUT_KEYS) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) {
      const sanitized = sanitizeExtractedPath(value)
      if (sanitized) {
        if (isAbsolutePathLike(sanitized)) {
          paths.push(sanitized)
        } else {
          const joined = joinWithWorkspace(workspacePath, sanitized)
          if (joined) {
            paths.push(joined)
          }
        }
      }
      parts.push(`${key}=${value.trim().slice(0, 180)}`)
    }
  }
  const command = input.command
  if (typeof command === 'string' && command.trim()) {
    const trimmed = command.trim()
    paths.push(...extractPathsFromText(trimmed, workspacePath))
    parts.push(`command=${trimmed.slice(0, 260)}`)
  }
  const description = input.description
  if (typeof description === 'string' && description.trim() && parts.length > 0) {
    parts.push(`desc=${description.trim().slice(0, 120)}`)
  }
  if (parts.length === 0) {
    return { summary: null, paths }
  }
  return { summary: `[tool:${name}] ${parts.join(' | ')}`, paths }
}

function clipText(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+\n/g, '\n').trim()
  if (normalized.length <= maxChars) {
    return normalized
  }
  const head = Math.floor(maxChars * 0.6)
  const tail = maxChars - head - 5
  return `${normalized.slice(0, head)}\n...\n${normalized.slice(-tail)}`
}

export function buildSessionWorktreeInferenceInput(
  messages: readonly NativeChatMessage[],
  workspacePath?: string
): { turns: SessionWorktreeInferenceTurn[]; candidatePaths: string[] } {
  const allTurns: SessionWorktreeInferenceTurn[] = []
  const pathScores = new Map<string, number>()

  const recordPath = (pathValue: string, weight: number, recencyBonus: number): void => {
    const normalized = pathValue.replace(/[\\/]+$/, '') || pathValue
    const lower = normalizeSeparators(normalized).toLowerCase()
    const worktreeBonus = lower.includes('/worktrees/') || lower.includes('/worktree/') ? 4 : 0
    pathScores.set(
      normalized,
      (pathScores.get(normalized) ?? 0) + weight + worktreeBonus + recencyBonus
    )
  }

  const total = Math.max(1, messages.length)
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    const recencyBonus = (index + 1) / total
    const textParts: string[] = []
    const toolParts: string[] = []

    for (const block of message.blocks) {
      if (block.type === 'text' && block.text.trim()) {
        textParts.push(block.text.trim())
        for (const extracted of extractPathsFromText(block.text, workspacePath)) {
          recordPath(extracted, message.role === 'assistant' ? 3 : 2, recencyBonus)
        }
      } else if (block.type === 'tool-call') {
        const { summary, paths } = summarizeToolCall(block.name, block.input, workspacePath)
        if (summary) {
          toolParts.push(summary)
        }
        for (const extracted of paths) {
          recordPath(extracted, 2, recencyBonus)
        }
      } else if (block.type === 'tool-result' && block.editPatch?.filePath) {
        const sanitized = sanitizeExtractedPath(block.editPatch.filePath)
        if (sanitized) {
          const resolved = isAbsolutePathLike(sanitized)
            ? sanitized
            : joinWithWorkspace(workspacePath, sanitized)
          if (resolved) {
            recordPath(resolved, 3, recencyBonus)
          }
        }
      }
    }

    if (textParts.length > 0 && (message.role === 'user' || message.role === 'assistant')) {
      allTurns.push({
        role: message.role,
        text: clipText(textParts.join('\n'), MAX_TURN_TEXT_CHARS)
      })
    }
    if (toolParts.length > 0) {
      allTurns.push({
        role: 'tool',
        text: clipText(toolParts.slice(-4).join('\n'), MAX_TURN_TEXT_CHARS)
      })
    }
  }

  // Keep the opening user prompts plus as many most-recent turns as fit the character budget.
  const headIndices = new Set<number>()
  let userCount = 0
  for (let i = 0; i < allTurns.length && userCount < HEAD_USER_TURNS; i += 1) {
    if (allTurns[i].role === 'user') {
      headIndices.add(i)
      userCount += 1
    }
  }

  const headTurns: SessionWorktreeInferenceTurn[] = []
  let usedChars = 0
  for (const idx of headIndices) {
    const turn = allTurns[idx]
    headTurns.push(turn)
    usedChars += turn.text.length + 16
  }

  const tailTurns: SessionWorktreeInferenceTurn[] = []
  for (let i = allTurns.length - 1; i >= 0; i -= 1) {
    if (headIndices.has(i)) {
      continue
    }
    const turn = allTurns[i]
    const cost = turn.text.length + 16
    if (usedChars + cost > MAX_TOTAL_DIGEST_CHARS && tailTurns.length > 0) {
      break
    }
    tailTurns.push(turn)
    usedChars += cost
  }
  tailTurns.reverse()

  const candidatePaths = [...pathScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_CANDIDATE_PATHS)
    .map(([pathValue]) => pathValue)

  return {
    turns: [...headTurns, ...tailTurns],
    candidatePaths
  }
}
