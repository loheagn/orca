import type { AgentType } from '../../agent-status/contracts/agent-status-types'

export const DEFAULT_OPENROUTER_WORKTREE_MODEL = 'google/gemini-2.5-flash-lite'

export type SessionWorktreeCandidateKind = 'git-worktree' | 'git-repo' | 'dir' | 'workspace'

export type SessionWorktreeCandidate = {
  path: string
  kind: SessionWorktreeCandidateKind
  recommended?: boolean
}

export type SessionWorktreeInferenceTurn = {
  role: 'user' | 'assistant' | 'tool'
  text: string
}

export type SessionWorktreeInferenceRequest = {
  sessionId?: string
  agent?: AgentType
  workspacePath?: string
  isLocalHost: boolean
  model?: string
  turns: SessionWorktreeInferenceTurn[]
  candidatePaths: string[]
}

export type SessionWorktreeInferenceResult =
  | {
      ok: true
      worktreePath: string
      candidates: SessionWorktreeCandidate[]
      source: 'inferred' | 'workspace-fallback'
      reason?: string
      model?: string
    }
  | {
      ok: false
      error: string
      code?: 'missing-api-key' | 'network' | 'no-path'
    }

export type OpenRouterWorktreeConfig = {
  hasApiKey: boolean
  source: 'saved' | 'environment' | null
  defaultModel: string
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseOpenRouterWorktreeResponse(rawContent: string): {
  worktreePath: string | null
  candidates: string[]
  reason?: string
} {
  const trimmed = rawContent.trim()
  const unwrapped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = unwrapped.indexOf('{')
  const end = unwrapped.lastIndexOf('}')
  const jsonSlice = start !== -1 && end > start ? unwrapped.slice(start, end + 1) : unwrapped

  try {
    const parsed: unknown = JSON.parse(jsonSlice)
    if (isPlainRecord(parsed)) {
      const worktreePath =
        typeof parsed.worktreePath === 'string' && parsed.worktreePath.trim()
          ? parsed.worktreePath.trim()
          : null
      const candidates = Array.isArray(parsed.candidates)
        ? parsed.candidates
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        : []
      const reason =
        typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : undefined
      return { worktreePath, candidates, reason }
    }
  } catch {
    // Fall back to path regex if the model replied with plain text.
  }

  const fallbackMatch = unwrapped.match(
    /(?:\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._@+-]+)+)|(?:[A-Za-z]:\\[^\s`'"()[\]{}<>]+)/
  )
  return { worktreePath: fallbackMatch?.[0] ?? null, candidates: [] }
}
