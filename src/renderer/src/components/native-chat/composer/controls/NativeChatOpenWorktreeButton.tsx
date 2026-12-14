import { createContext, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import vscodeIconUrl from '@/assets/editor-brands/vscode.png?url'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { useAppStore } from '@/store'
import { useShallow } from '@/store/shallow'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { parseRoutableExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import type { SessionWorktreeCandidate } from '../../../../../../shared/native-chat/worktree-inference/session-worktree-inference'
import {
  createNativeChatComposerWorkspaceSelector,
  type NativeChatComposerWorkspaceTarget
} from './native-chat-composer-workspace'
import {
  buildPinnedWorktreeWorkspaceKey,
  clearPinnedWorktreePath,
  getEmptyPinnedWorktreeStoreSnapshot,
  getPinnedWorktreeStoreSnapshot,
  resolvePinnedWorktreeFromSnapshot,
  savePinnedWorktreePath,
  subscribePinnedWorktreeStore,
  type PinnedWorktreeScope
} from './native-chat-pinned-worktree-store'
import {
  buildTranscriptFingerprint,
  getCachedWorktree,
  mergePinnedWorktreeCandidates,
  openWorktreePathInVsCode,
  runSessionWorktreeInference,
  setCachedWorktree,
  showWorktreeInferenceFailureToast,
  WORKTREE_INFERENCE_SETTINGS_SECTION_ID
} from './open-worktree-in-vscode'
import { NativeChatWorktreePickerContent } from './NativeChatWorktreePickerContent'

export { WORKTREE_INFERENCE_SETTINGS_SECTION_ID }

export type NativeChatOpenWorktreeContext = {
  terminalTabId: string
  draftScopeKey: string
  agent?: AgentType
  structuredTransport?: NativeChatComposerWorkspaceTarget & { sessionId?: string }
  messages?: readonly NativeChatMessage[]
}

export const NativeChatOpenWorktreeContextValue =
  createContext<NativeChatOpenWorktreeContext | null>(null)

export function NativeChatOpenWorktreeButton(
  props: NativeChatOpenWorktreeContext
): React.JSX.Element | null {
  if (isWebClientLocation()) {
    return null
  }
  return <NativeChatOpenWorktreeButtonInner key={props.draftScopeKey} {...props} />
}

function NativeChatOpenWorktreeButtonInner({
  terminalTabId,
  draftScopeKey,
  agent,
  structuredTransport,
  messages
}: NativeChatOpenWorktreeContext): React.JSX.Element {
  const t = useTranslate()
  const [inferring, setInferring] = useState(false)
  const [lastInferredPath, setLastInferredPath] = useState<string | null>(
    () => getCachedWorktree(draftScopeKey)?.worktreePath ?? null
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerScope, setPickerScope] = useState<PinnedWorktreeScope>('workspace')
  const [candidates, setCandidates] = useState<SessionWorktreeCandidate[]>([])
  const [pickerError, setPickerError] = useState<string | null>(null)
  const requestSeqRef = useRef(0)

  const pinnedStore = useSyncExternalStore(
    subscribePinnedWorktreeStore,
    getPinnedWorktreeStoreSnapshot,
    getEmptyPinnedWorktreeStoreSnapshot
  )

  const { worktreeId, runtimeEnvironmentId, pendingCreationId } = structuredTransport ?? {}
  const hasTransport = structuredTransport !== undefined
  const selector = useMemo(
    () =>
      createNativeChatComposerWorkspaceSelector(
        terminalTabId,
        hasTransport
          ? { worktreeId, runtimeEnvironmentId: runtimeEnvironmentId ?? null, pendingCreationId }
          : undefined,
        pendingCreationId
      ),
    [terminalTabId, worktreeId, runtimeEnvironmentId, hasTransport, pendingCreationId]
  )
  const {
    worktreeId: rowWorktreeId,
    hostId,
    checkout: workspaceLabel,
    path: workspacePath
  } = useAppStore(useShallow(selector))

  const workspaceKey = buildPinnedWorktreeWorkspaceKey({
    hostId,
    worktreeId: rowWorktreeId ?? structuredTransport?.worktreeId,
    workspacePath
  })
  const {
    workspacePath: workspacePinnedPath,
    sessionPath: sessionPinnedPath,
    effectivePath: effectivePinnedPath,
    effectiveScope: effectivePinScope
  } = resolvePinnedWorktreeFromSnapshot(pinnedStore, workspaceKey, draftScopeKey)

  const isLocalHost = !hostId || parseRoutableExecutionHostId(hostId)?.kind === 'local'
  const modifierKeyLabel = getShortcutPlatform() === 'darwin' ? '⌘' : 'Ctrl'
  const effectivePickerScope: PinnedWorktreeScope = workspaceKey ? pickerScope : 'session'

  const openPath = (targetPath: string, pinnedScope?: PinnedWorktreeScope) =>
    openWorktreePathInVsCode({ targetPath, hostId, rowWorktreeId, pinnedScope, t })

  const runInference = () =>
    runSessionWorktreeInference({
      sessionId: structuredTransport?.sessionId,
      agent,
      workspacePath,
      isLocalHost,
      messages: messages ?? []
    })

  const setMergedCandidates = (list: readonly SessionWorktreeCandidate[]): void => {
    setCandidates(
      mergePinnedWorktreeCandidates({
        candidates: list,
        sessionPinnedPath,
        workspacePinnedPath,
        workspacePath
      })
    )
  }

  const handleCommandClick = async (): Promise<void> => {
    const seq = ++requestSeqRef.current
    setPickerScope(sessionPinnedPath || !workspaceKey ? 'session' : 'workspace')
    setPickerOpen(true)
    setPickerError(null)
    setCandidates([])
    setInferring(true)
    try {
      const inferred = await runInference()
      if (seq !== requestSeqRef.current) {
        return
      }
      if (!inferred) {
        setMergedCandidates([])
        return
      }
      if (!inferred.ok) {
        showWorktreeInferenceFailureToast(t, inferred.code, inferred.error)
        setPickerError(inferred.error)
        setMergedCandidates([])
        return
      }
      const fingerprint = buildTranscriptFingerprint(messages ?? [], workspacePath)
      setCachedWorktree(draftScopeKey, { fingerprint, worktreePath: inferred.worktreePath })
      setLastInferredPath(inferred.worktreePath)
      setMergedCandidates(
        inferred.candidates.length > 0
          ? inferred.candidates
          : [{ path: inferred.worktreePath, kind: 'git-worktree', recommended: true }]
      )
    } catch (error) {
      if (seq !== requestSeqRef.current) {
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      showWorktreeInferenceFailureToast(t, 'network', message)
      setPickerError(message)
      setMergedCandidates([])
    } finally {
      if (seq === requestSeqRef.current) {
        setInferring(false)
      }
    }
  }

  const handlePlainClick = async (forceReinfer: boolean): Promise<void> => {
    if (inferring) {
      return
    }
    if (effectivePinnedPath) {
      await openPath(effectivePinnedPath)
      return
    }
    const fingerprint = buildTranscriptFingerprint(messages ?? [], workspacePath)
    const cached = getCachedWorktree(draftScopeKey)
    if (!forceReinfer && cached && cached.fingerprint === fingerprint) {
      await openPath(cached.worktreePath)
      return
    }
    if (!window.api?.nativeChat?.inferSessionWorktree) {
      if (workspacePath) {
        await openPath(workspacePath)
      }
      return
    }
    const seq = ++requestSeqRef.current
    setInferring(true)
    try {
      const inferred = await runInference()
      if (seq !== requestSeqRef.current || !inferred) {
        return
      }
      if (!inferred.ok) {
        showWorktreeInferenceFailureToast(t, inferred.code, inferred.error)
        return
      }
      setCachedWorktree(draftScopeKey, { fingerprint, worktreePath: inferred.worktreePath })
      setLastInferredPath(inferred.worktreePath)
      await openPath(inferred.worktreePath)
    } catch (error) {
      if (seq === requestSeqRef.current) {
        showWorktreeInferenceFailureToast(
          t,
          'network',
          error instanceof Error ? error.message : String(error)
        )
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setInferring(false)
      }
    }
  }

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>): void => {
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault()
      void handleCommandClick()
      return
    }
    setPickerOpen(false)
    void handlePlainClick(event.shiftKey)
  }

  const handleSelectCandidate = (selectedPath: string): void => {
    const scope: PinnedWorktreeScope =
      effectivePickerScope === 'workspace' && workspaceKey ? 'workspace' : 'session'
    const key = scope === 'workspace' ? workspaceKey! : draftScopeKey
    savePinnedWorktreePath(scope, key, selectedPath)
    setPickerOpen(false)
    void openPath(selectedPath, scope)
  }

  const handleBrowseLocal = async (): Promise<void> => {
    const picked = await window.api.shell.pickDirectory({
      defaultPath: effectivePinnedPath ?? workspacePath
    })
    if (picked) {
      handleSelectCandidate(picked)
    }
  }

  const handleUnpin = (scope: PinnedWorktreeScope): void => {
    if (scope === 'workspace') {
      if (workspaceKey) {
        clearPinnedWorktreePath('workspace', workspaceKey)
      }
      setPickerOpen(false)
      toast.success(
        t(
          'components.native-chat.composer.unpinnedWorkspaceWorktree',
          'Unpinned worktree for this workspace.'
        )
      )
      return
    }
    clearPinnedWorktreePath('session', draftScopeKey)
    setPickerOpen(false)
    toast.success(
      t(
        'components.native-chat.composer.unpinnedSessionWorktree',
        'Cleared chat-specific worktree override.'
      )
    )
  }

  const displayedPath = effectivePinnedPath ?? lastInferredPath
  const label = inferring
    ? t('components.native-chat.composer.openWorktreeInferring', 'Inferring worktree path…')
    : t('components.native-chat.composer.openWorktreeInVsCode', 'Open worktree in VS Code')

  const displayedPathLabel =
    effectivePinScope === 'session' && effectivePinnedPath
      ? t(
          'components.native-chat.composer.openWorktreePinnedSessionValue',
          'Pinned for this chat: {{path}}',
          { path: effectivePinnedPath }
        )
      : effectivePinScope === 'workspace' && effectivePinnedPath
        ? t(
            'components.native-chat.composer.openWorktreePinnedWorkspaceValue',
            'Pinned for workspace: {{path}}',
            { path: effectivePinnedPath }
          )
        : displayedPath

  return (
    <Popover
      open={pickerOpen}
      onOpenChange={(open) => {
        setPickerOpen(open)
        if (!open) {
          requestSeqRef.current += 1
          setInferring(false)
        }
      }}
    >
      <Tooltip open={pickerOpen ? false : undefined}>
        <PopoverAnchor asChild>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              disabled={inferring && !pickerOpen}
              onClick={handleClick}
              className="relative pointer-coarse:size-11"
            >
              {inferring ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <>
                  <img
                    src={vscodeIconUrl}
                    width={15}
                    height={15}
                    alt=""
                    aria-hidden
                    className="shrink-0 opacity-85 transition-opacity group-hover:opacity-100"
                    style={{ borderRadius: 2 }}
                  />
                  {effectivePinnedPath ? (
                    <span
                      aria-hidden
                      className="absolute right-1 bottom-1 size-1.5 rounded-full bg-primary"
                    />
                  ) : null}
                </>
              )}
            </Button>
          </TooltipTrigger>
        </PopoverAnchor>
        <TooltipContent side="top" sideOffset={4} className="max-w-sm">
          <div className="flex flex-col gap-0.5">
            <span>{label}</span>
            {!inferring && displayedPathLabel ? (
              <span className="truncate font-mono text-2xs opacity-80">{displayedPathLabel}</span>
            ) : null}
            {!inferring ? (
              <span className="text-2xs opacity-70">
                {t(
                  'components.native-chat.composer.openWorktreeCommandHint',
                  '{{modifier}}+click to re-infer and choose (workspace / chat)',
                  { modifier: modifierKeyLabel }
                )}
              </span>
            ) : null}
          </div>
        </TooltipContent>
      </Tooltip>
      <PopoverContent side="top" align="start" tone="menu" wheelScroll className="w-96">
        <NativeChatWorktreePickerContent
          loading={inferring}
          candidates={candidates}
          targetScope={effectivePickerScope}
          canPinWorkspace={workspaceKey !== null}
          workspaceLabel={workspaceLabel}
          workspacePinnedPath={workspacePinnedPath}
          sessionPinnedPath={sessionPinnedPath}
          errorMessage={pickerError}
          canBrowseLocal={isLocalHost}
          onTargetScopeChange={setPickerScope}
          onSelect={handleSelectCandidate}
          onBrowseLocal={() => void handleBrowseLocal()}
          onUnpin={handleUnpin}
        />
      </PopoverContent>
    </Popover>
  )
}
