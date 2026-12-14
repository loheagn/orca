import {
  isPlainRecord,
  type SessionWorktreeCandidate,
  type SessionWorktreeInferenceTurn
} from '../../../shared/native-chat/worktree-inference/session-worktree-inference-types'
import type { VerifiedLocalCandidate } from './local-worktree-candidates'

export function buildWorktreeInferenceSystemPrompt(): string {
  return [
    'You determine the active git worktree (or repository root) directory path for a coding-agent chat session so it can be opened in VS Code.',
    'Rules:',
    '1. Return ONLY a JSON object with shape {"worktreePath": string | null, "candidates": string[], "reason": string}.',
    '2. Prefer the specific git worktree root directory the session created, checked out, edited, or tested inside (for example "<workspace>/worktrees/<task>/<repo>"), rather than a parent meta-workspace directory or a deeper source subdirectory like "pkg/...".',
    '3. Put up to 5 plausible worktree/repository root directory paths in "candidates" ordered from most likely to least likely (with worktreePath first when non-null).',
    '4. If the session worked on multiple worktrees over time, choose the MOST RECENT active worktree as worktreePath and include earlier ones in candidates.',
    '5. Never return a file path, temporary directory (/tmp, /private/tmp, /var/folders), or agent skill/config directory (~/.claude, ~/.codex).',
    '6. If verified local candidate directories are provided, strongly prefer exact paths from that list when they match the conversation.',
    '7. If the session worked directly inside the workspace root with no separate sub-worktree, return the workspace path.'
  ].join('\n')
}

export function buildWorktreeInferenceUserPrompt(input: {
  workspacePath?: string
  verifiedCandidates: readonly VerifiedLocalCandidate[]
  rawCandidates: readonly string[]
  turns: readonly SessionWorktreeInferenceTurn[]
}): string {
  const sections: string[] = []
  if (input.workspacePath) {
    sections.push(`Workspace directory: ${input.workspacePath}`)
  }
  if (input.verifiedCandidates.length > 0) {
    const lines = input.verifiedCandidates.map((item) => `- [${item.kind}] ${item.path}`)
    sections.push(`Verified existing directories referenced by the session:\n${lines.join('\n')}`)
  } else if (input.rawCandidates.length > 0) {
    const lines = input.rawCandidates.slice(0, 15).map((item) => `- ${item}`)
    sections.push(`Paths referenced by the session:\n${lines.join('\n')}`)
  }
  if (input.turns.length > 0) {
    const lines = input.turns.map((turn) => `[${turn.role}]\n${turn.text}`)
    sections.push(
      `Session transcript excerpts (oldest opening prompts + most recent turns):\n${lines.join('\n\n')}`
    )
  }
  return sections.join('\n\n')
}

export function sanitizeOpenRouterErrorMessage(message: string, apiKey: string): string {
  const redacted = apiKey.length >= 8 ? message.split(apiKey).join('[redacted]') : message
  return redacted.trim() || 'OpenRouter request failed.'
}

export function resolveRemoteOrNormalizedPath(
  rawPath: string,
  workspacePath?: string
): string | null {
  const trimmed = rawPath.trim().replace(/^['"`]+|['"`]+$/g, '')
  if (!trimmed) {
    return null
  }
  if (trimmed.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return trimmed.replace(/[\\/]+$/, '') || trimmed
  }
  if (workspacePath) {
    const sep = workspacePath.includes('\\') && !workspacePath.includes('/') ? '\\' : '/'
    const base = workspacePath.replace(/[\\/]+$/, '')
    const rel = trimmed.replace(/^\.\//, '').replace(/[\\/]+$/, '')
    return `${base}${sep}${sep === '\\' ? rel.replace(/\//g, '\\') : rel.replace(/\\/g, '/')}`
  }
  return null
}

export function readOpenRouterErrorMessage(payload: unknown, status: number): string {
  if (isPlainRecord(payload) && isPlainRecord(payload.error)) {
    const message = payload.error.message
    if (typeof message === 'string' && message.trim()) {
      return message
    }
  }
  return `OpenRouter returned HTTP ${status}`
}

export function readOpenRouterChoiceContent(payload: unknown): string {
  if (!isPlainRecord(payload) || !Array.isArray(payload.choices) || payload.choices.length === 0) {
    return ''
  }
  const first: unknown = payload.choices[0]
  if (!isPlainRecord(first) || !isPlainRecord(first.message)) {
    return ''
  }
  return typeof first.message.content === 'string' ? first.message.content : ''
}

export function buildRemoteWorktreeCandidates(input: {
  primaryPath: string
  llmCandidates: readonly string[]
  rawCandidates: readonly string[]
  workspacePath?: string
}): SessionWorktreeCandidate[] {
  const result: SessionWorktreeCandidate[] = []
  const seen = new Set<string>()
  const normalizedWorkspace = input.workspacePath?.replace(/[\\/]+$/, '') || input.workspacePath
  const push = (rawPath: string, recommended = false): void => {
    const resolved = resolveRemoteOrNormalizedPath(rawPath, input.workspacePath)
    if (!resolved || seen.has(resolved)) {
      return
    }
    seen.add(resolved)
    const lower = resolved.replace(/\\/g, '/').toLowerCase()
    const kind: SessionWorktreeCandidate['kind'] =
      normalizedWorkspace && resolved === normalizedWorkspace
        ? 'workspace'
        : lower.includes('/worktrees/') || lower.includes('/worktree/')
          ? 'git-worktree'
          : 'dir'
    result.push({ path: resolved, kind, ...(recommended ? { recommended: true } : {}) })
  }
  push(input.primaryPath, true)
  for (const item of input.llmCandidates.slice(0, 8)) {
    push(item)
  }
  for (const item of input.rawCandidates.slice(0, 8)) {
    push(item)
  }
  if (input.workspacePath) {
    push(input.workspacePath)
  }
  return result.slice(0, 12)
}
