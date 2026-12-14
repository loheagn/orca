import { toast } from 'sonner'
import { getWorkspaceEditorSshHost } from '@/components/file-actions/workspace-editor-ssh-target'
import { showOpenFailureToast } from '@/components/sidebar/workspace-actions/open/worktree-open-failure-toast'
import type { Translate } from '@/i18n/use-translate'
import { getExternalEditorOpenCapability } from '@/lib/files/os-open/external-editor-open-capability'
import { getRouteForLocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'
import { useAppStore } from '@/store'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { BUILT_IN_EDITOR_COMMANDS } from '../../../../../../shared/editor/launch/open-in-applications'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { nativeChatWorktreeInferenceModel } from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import {
  buildSessionWorktreeInferenceInput,
  DEFAULT_OPENROUTER_WORKTREE_MODEL,
  type SessionWorktreeCandidate,
  type SessionWorktreeInferenceResult
} from '../../../../../../shared/native-chat/worktree-inference/session-worktree-inference'
import type { PinnedWorktreeScope } from './native-chat-pinned-worktree-store'

export const WORKTREE_INFERENCE_SETTINGS_SECTION_ID = 'chat-worktree-inference'

type CachedInference = {
  fingerprint: string
  worktreePath: string
}

const MAX_CACHE_ENTRIES = 64
const inferredWorktreeCache = new Map<string, CachedInference>()

export function getCachedWorktree(scopeKey: string): CachedInference | undefined {
  return inferredWorktreeCache.get(scopeKey)
}

export function setCachedWorktree(scopeKey: string, entry: CachedInference): void {
  if (inferredWorktreeCache.size >= MAX_CACHE_ENTRIES && !inferredWorktreeCache.has(scopeKey)) {
    const oldestKey = inferredWorktreeCache.keys().next().value
    if (oldestKey !== undefined) {
      inferredWorktreeCache.delete(oldestKey)
    }
  }
  inferredWorktreeCache.set(scopeKey, entry)
}

export function buildTranscriptFingerprint(
  messages: readonly NativeChatMessage[] | undefined,
  workspacePath: string | undefined
): string {
  if (!messages || messages.length === 0) {
    return `empty:${workspacePath ?? ''}`
  }
  const last = messages.at(-1)
  return `${messages.length}:${last?.id ?? ''}:${last?.blocks.length ?? 0}:${workspacePath ?? ''}`
}

export function mergePinnedWorktreeCandidates(input: {
  candidates: readonly SessionWorktreeCandidate[]
  sessionPinnedPath: string | null
  workspacePinnedPath: string | null
  workspacePath: string | undefined
}): SessionWorktreeCandidate[] {
  const list: SessionWorktreeCandidate[] = []
  const seen = new Set<string>()
  const push = (candidate: SessionWorktreeCandidate): void => {
    if (!candidate.path || seen.has(candidate.path)) {
      return
    }
    seen.add(candidate.path)
    list.push(candidate)
  }
  for (const candidate of input.candidates) {
    push(candidate)
  }
  if (input.sessionPinnedPath) {
    push({ path: input.sessionPinnedPath, kind: 'git-worktree' })
  }
  if (input.workspacePinnedPath) {
    push({ path: input.workspacePinnedPath, kind: 'git-worktree' })
  }
  if (input.workspacePath) {
    push({ path: input.workspacePath, kind: 'workspace' })
  }
  return list
}

function openWorktreeInferenceSettings(): void {
  const store = useAppStore.getState()
  store.openSettingsPage()
  store.openSettingsTarget({
    pane: 'chat',
    repoId: null,
    sectionId: WORKTREE_INFERENCE_SETTINGS_SECTION_ID
  })
}

export function showWorktreeInferenceFailureToast(
  t: Translate,
  code: 'missing-api-key' | 'network' | 'no-path' | undefined,
  error: string
): void {
  if (code === 'missing-api-key') {
    toast.error(
      t(
        'components.native-chat.composer.openWorktreeMissingApiKey',
        'Configure an OpenRouter API key in Chat settings to infer the worktree path.'
      ),
      {
        action: {
          label: t('components.native-chat.composer.openSettingsAction', 'Settings'),
          onClick: openWorktreeInferenceSettings
        }
      }
    )
    return
  }
  toast.error(
    t(
      'components.native-chat.composer.openWorktreeInferFailed',
      'Could not infer worktree path: {{error}}',
      { error }
    )
  )
}

export async function runSessionWorktreeInference(input: {
  sessionId?: string
  agent?: AgentType
  workspacePath?: string
  isLocalHost: boolean
  messages: readonly NativeChatMessage[]
}): Promise<SessionWorktreeInferenceResult | null> {
  const inferApi = window.api?.nativeChat?.inferSessionWorktree
  if (!inferApi) {
    return null
  }
  const { turns, candidatePaths } = buildSessionWorktreeInferenceInput(
    input.messages,
    input.workspacePath
  )
  const model = nativeChatWorktreeInferenceModel(
    useAppStore.getState().settings,
    DEFAULT_OPENROUTER_WORKTREE_MODEL
  )
  return inferApi({
    sessionId: input.sessionId,
    agent: input.agent,
    workspacePath: input.workspacePath,
    isLocalHost: input.isLocalHost,
    model,
    turns,
    candidatePaths
  })
}

export async function openWorktreePathInVsCode(input: {
  targetPath: string
  hostId?: ExecutionHostId
  rowWorktreeId?: string
  pinnedScope?: PinnedWorktreeScope
  t: Translate
}): Promise<boolean> {
  const owner = input.hostId ?? 'local'
  const route = getRouteForLocalPathOpenOwner(owner)
  const workspaceRef = input.rowWorktreeId
    ? { workspaceId: input.rowWorktreeId, hostId: input.hostId }
    : null
  const capability = getExternalEditorOpenCapability({
    connectionId: route.connectionId,
    command: BUILT_IN_EDITOR_COMMANDS.vscode,
    runtimeEnvironmentId: route.runtimeEnvironmentId,
    ownerUnresolved: route.ownerUnresolved,
    runtimeSshHost: getWorkspaceEditorSshHost(useAppStore.getState(), workspaceRef)
  })
  if (!capability.allowed) {
    if (capability.reason === 'remote-runtime') {
      showOpenFailureToast({ ok: false, reason: 'remote-runtime-unsupported' }, false)
    } else {
      showOpenFailureToast({ ok: false, reason: 'remote-editor-unsupported' }, true)
    }
    return false
  }
  const editorConnectionId = capability.sshTargetId ?? route.connectionId
  const result = await window.api.shell.openInExternalEditor({
    path: input.targetPath,
    builtInEditorId: 'vscode',
    connectionId: editorConnectionId,
    ownerHostId: owner
  })
  if (!result.ok) {
    showOpenFailureToast(result, Boolean(editorConnectionId?.trim()), 'path')
    return false
  }
  const successMessage =
    input.pinnedScope === 'workspace'
      ? input.t(
          'components.native-chat.composer.pinnedWorkspaceAndOpenedWorktreeInVsCode',
          'Pinned for workspace and opened in VS Code: {{path}}',
          { path: input.targetPath }
        )
      : input.pinnedScope === 'session'
        ? input.t(
            'components.native-chat.composer.pinnedSessionAndOpenedWorktreeInVsCode',
            'Pinned for this chat and opened in VS Code: {{path}}',
            { path: input.targetPath }
          )
        : input.t(
            'components.native-chat.composer.openedWorktreeInVsCode',
            'Opened in VS Code: {{path}}',
            { path: input.targetPath }
          )
  toast.success(successMessage)
  return true
}
