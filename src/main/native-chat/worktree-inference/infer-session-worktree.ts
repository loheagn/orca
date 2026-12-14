import {
  buildSessionWorktreeInferenceInput,
  DEFAULT_OPENROUTER_WORKTREE_MODEL,
  parseOpenRouterWorktreeResponse,
  type SessionWorktreeInferenceRequest,
  type SessionWorktreeInferenceResult
} from '../../../shared/native-chat/worktree-inference/session-worktree-inference'
import { readNativeChatTranscriptTail } from '../transcript-tail-reader'
import {
  buildLocalWorktreeCandidates,
  inspectLocalWorktreeCandidates,
  normalizeInferredLocalWorktreePath
} from './local-worktree-candidates'
import { readOpenRouterWorktreeApiKey } from './openrouter-worktree-key-store'
import {
  buildRemoteWorktreeCandidates,
  buildWorktreeInferenceSystemPrompt,
  buildWorktreeInferenceUserPrompt,
  readOpenRouterChoiceContent,
  readOpenRouterErrorMessage,
  resolveRemoteOrNormalizedPath,
  sanitizeOpenRouterErrorMessage
} from './openrouter-worktree-prompt'

const OPENROUTER_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions'
const OPENROUTER_REQUEST_TIMEOUT_MS = 20_000

type InferSessionWorktreeDeps = {
  readApiKey?: () => Promise<string | null>
  fetchFn?: typeof fetch
}

export async function inferSessionWorktree(
  request: SessionWorktreeInferenceRequest,
  deps: InferSessionWorktreeDeps = {}
): Promise<SessionWorktreeInferenceResult> {
  let turns = request.turns
  let candidatePaths = request.candidatePaths

  // Fallback to local provider transcript tail when renderer has not loaded messages yet.
  if (turns.length === 0 && request.isLocalHost && request.sessionId && request.agent) {
    try {
      const tail = await readNativeChatTranscriptTail({
        agent: request.agent,
        sessionId: request.sessionId,
        limit: 120,
        sourceOrder: true
      })
      if ('messages' in tail && tail.messages.length > 0) {
        const extracted = buildSessionWorktreeInferenceInput(tail.messages, request.workspacePath)
        turns = extracted.turns
        candidatePaths = extracted.candidatePaths
      }
    } catch {
      // Best-effort local transcript lookup; continue with whatever context is available.
    }
  }

  if (turns.length === 0 && candidatePaths.length === 0) {
    if (request.workspacePath) {
      return {
        ok: true,
        worktreePath: request.workspacePath,
        candidates: [{ path: request.workspacePath, kind: 'workspace', recommended: true }],
        source: 'workspace-fallback',
        reason: 'Session has no messages yet; opening the workspace directory.'
      }
    }
    return {
      ok: false,
      code: 'no-path',
      error: 'No workspace or session history is available to infer a worktree path.'
    }
  }

  const readApiKey = deps.readApiKey ?? readOpenRouterWorktreeApiKey
  const apiKey = await readApiKey()
  if (!apiKey) {
    return {
      ok: false,
      code: 'missing-api-key',
      error: 'OpenRouter API key is not configured.'
    }
  }

  const verifiedCandidates = request.isLocalHost
    ? await inspectLocalWorktreeCandidates(candidatePaths, request.workspacePath)
    : []

  const model = request.model?.trim() || DEFAULT_OPENROUTER_WORKTREE_MODEL
  const fetchFn = deps.fetchFn ?? fetch

  let response: Response
  try {
    response = await fetchFn(OPENROUTER_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Orca'
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 300,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildWorktreeInferenceSystemPrompt() },
          {
            role: 'user',
            content: buildWorktreeInferenceUserPrompt({
              workspacePath: request.workspacePath,
              verifiedCandidates,
              rawCandidates: candidatePaths,
              turns
            })
          }
        ]
      }),
      signal: AbortSignal.timeout(OPENROUTER_REQUEST_TIMEOUT_MS)
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      code: 'network',
      error: sanitizeOpenRouterErrorMessage(message, apiKey)
    }
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    return {
      ok: false,
      code: 'network',
      error: sanitizeOpenRouterErrorMessage(
        readOpenRouterErrorMessage(payload, response.status),
        apiKey
      )
    }
  }

  const parsed = parseOpenRouterWorktreeResponse(readOpenRouterChoiceContent(payload))

  if (request.isLocalHost) {
    const normalized = await normalizeInferredLocalWorktreePath(
      parsed.worktreePath,
      request.workspacePath,
      verifiedCandidates
    )
    if (!normalized) {
      return {
        ok: false,
        code: 'no-path',
        error: 'Could not find an existing local worktree directory for this session.'
      }
    }
    const candidates = await buildLocalWorktreeCandidates({
      primaryPath: normalized.path,
      llmCandidates: parsed.candidates,
      verifiedCandidates,
      workspacePath: request.workspacePath
    })
    return {
      ok: true,
      worktreePath: normalized.path,
      candidates,
      source: normalized.source,
      reason: parsed.reason,
      model
    }
  }

  const remotePath = parsed.worktreePath
    ? resolveRemoteOrNormalizedPath(parsed.worktreePath, request.workspacePath)
    : null
  if (remotePath) {
    return {
      ok: true,
      worktreePath: remotePath,
      candidates: buildRemoteWorktreeCandidates({
        primaryPath: remotePath,
        llmCandidates: parsed.candidates,
        rawCandidates: candidatePaths,
        workspacePath: request.workspacePath
      }),
      source: 'inferred',
      reason: parsed.reason,
      model
    }
  }
  if (request.workspacePath) {
    return {
      ok: true,
      worktreePath: request.workspacePath,
      candidates: buildRemoteWorktreeCandidates({
        primaryPath: request.workspacePath,
        llmCandidates: parsed.candidates,
        rawCandidates: candidatePaths,
        workspacePath: request.workspacePath
      }),
      source: 'workspace-fallback',
      reason: parsed.reason,
      model
    }
  }
  return {
    ok: false,
    code: 'no-path',
    error: 'Could not infer a worktree path for this session.'
  }
}
