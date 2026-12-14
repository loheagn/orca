import { Check, Folder, FolderGit2, FolderOpen, GitBranch, Loader2, PinOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { SessionWorktreeCandidate } from '../../../../../../shared/native-chat/worktree-inference/session-worktree-inference'
import type { PinnedWorktreeScope } from './native-chat-pinned-worktree-store'

function shortCandidateLabel(fullPath: string): string {
  const parts = fullPath
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .filter(Boolean)
  if (parts.length <= 2) {
    return parts.join('/') || fullPath
  }
  return parts.slice(-2).join('/')
}

function CandidateIcon({ kind }: { kind: SessionWorktreeCandidate['kind'] }): React.JSX.Element {
  if (kind === 'git-worktree') {
    return <GitBranch className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
  }
  if (kind === 'git-repo') {
    return <FolderGit2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
  }
  return <Folder className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
}

export function NativeChatWorktreePickerContent({
  loading,
  candidates,
  targetScope,
  canPinWorkspace,
  workspaceLabel,
  workspacePinnedPath,
  sessionPinnedPath,
  errorMessage,
  canBrowseLocal,
  onTargetScopeChange,
  onSelect,
  onBrowseLocal,
  onUnpin
}: {
  loading: boolean
  candidates: readonly SessionWorktreeCandidate[]
  targetScope: PinnedWorktreeScope
  canPinWorkspace: boolean
  workspaceLabel?: string
  workspacePinnedPath: string | null
  sessionPinnedPath: string | null
  errorMessage: string | null
  canBrowseLocal: boolean
  onTargetScopeChange: (scope: PinnedWorktreeScope) => void
  onSelect: (path: string) => void
  onBrowseLocal?: () => void
  onUnpin?: (scope: PinnedWorktreeScope) => void
}): React.JSX.Element {
  const t = useTranslate()
  const activeScopePinnedPath =
    targetScope === 'workspace' ? workspacePinnedPath : sessionPinnedPath

  const subtitle =
    targetScope === 'workspace'
      ? workspaceLabel
        ? t(
            'components.native-chat.composer.worktreePickerSubtitleWorkspaceNamed',
            'Shared by all chats in "{{workspace}}" by default.',
            { workspace: workspaceLabel }
          )
        : t(
            'components.native-chat.composer.worktreePickerSubtitleWorkspace',
            'Shared by all chats in this workspace by default.'
          )
      : t(
          'components.native-chat.composer.worktreePickerSubtitleSession',
          'Applies only to this chat, overriding the workspace default.'
        )

  const unpinLabel =
    targetScope === 'workspace'
      ? t('components.native-chat.composer.worktreePickerUnpinWorkspace', 'Unpin workspace')
      : t('components.native-chat.composer.worktreePickerUnpinSession', 'Clear chat override')

  return (
    <div className="flex flex-col gap-1.5 p-1.5">
      <div className="flex flex-col gap-1.5 px-1.5 pt-1 pb-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-medium text-foreground">
            {t('components.native-chat.composer.worktreePickerTitle', 'Choose worktree')}
          </div>
          {canPinWorkspace ? (
            <div
              role="radiogroup"
              aria-label={t('components.native-chat.composer.worktreePickerScopeLabel', 'Save for')}
              className="inline-flex items-center rounded-md bg-muted/70 p-0.5 text-2xs"
            >
              <button
                type="button"
                role="radio"
                aria-checked={targetScope === 'workspace'}
                onClick={() => onTargetScopeChange('workspace')}
                className={cn(
                  'rounded-sm px-1.5 py-0.5 transition-colors',
                  targetScope === 'workspace'
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('components.native-chat.composer.worktreePickerScopeWorkspace', 'Workspace')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={targetScope === 'session'}
                onClick={() => onTargetScopeChange('session')}
                className={cn(
                  'rounded-sm px-1.5 py-0.5 transition-colors',
                  targetScope === 'session'
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('components.native-chat.composer.worktreePickerScopeSession', 'This chat')}
              </button>
            </div>
          ) : null}
        </div>
        <div className="text-2xs text-muted-foreground">{subtitle}</div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 px-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
          <span>
            {t(
              'components.native-chat.composer.worktreePickerInferring',
              'Inferring worktree candidates…'
            )}
          </span>
        </div>
      ) : (
        <>
          {errorMessage ? (
            <div className="rounded-sm bg-destructive/10 px-2 py-1.5 text-2xs text-destructive">
              {errorMessage}
            </div>
          ) : null}

          {candidates.length > 0 ? (
            <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto scrollbar-sleek">
              {candidates.map((candidate) => {
                const isWorkspacePinned = workspacePinnedPath === candidate.path
                const isSessionPinned = sessionPinnedPath === candidate.path
                const isActiveCheck = activeScopePinnedPath === candidate.path
                return (
                  <button
                    key={candidate.path}
                    type="button"
                    onClick={() => onSelect(candidate.path)}
                    className="flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <CandidateIcon kind={candidate.kind} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-foreground">
                          {shortCandidateLabel(candidate.path)}
                        </span>
                        {candidate.recommended ? (
                          <span className="shrink-0 rounded bg-primary/15 px-1 py-0.5 text-2xs leading-none text-primary">
                            {t(
                              'components.native-chat.composer.worktreeCandidateRecommended',
                              'Recommended'
                            )}
                          </span>
                        ) : null}
                        {isWorkspacePinned ? (
                          <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-2xs leading-none text-muted-foreground">
                            {t(
                              'components.native-chat.composer.worktreeCandidatePinnedWorkspace',
                              'Workspace'
                            )}
                          </span>
                        ) : null}
                        {isSessionPinned ? (
                          <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-2xs leading-none text-muted-foreground">
                            {t(
                              'components.native-chat.composer.worktreeCandidatePinnedSession',
                              'This chat'
                            )}
                          </span>
                        ) : null}
                      </div>
                      <span className="truncate font-mono text-2xs text-muted-foreground">
                        {candidate.path}
                      </span>
                    </div>
                    {isActiveCheck ? (
                      <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="px-2 py-3 text-xs text-muted-foreground">
              {t(
                'components.native-chat.composer.worktreePickerEmpty',
                'No worktree candidates found for this chat.'
              )}
            </div>
          )}

          {canBrowseLocal || activeScopePinnedPath ? (
            <div className="mt-0.5 flex items-center justify-between gap-1 border-t border-border/60 pt-1">
              {canBrowseLocal && onBrowseLocal ? (
                <Button type="button" variant="ghost" size="xs" onClick={onBrowseLocal}>
                  <FolderOpen className="size-3.5" aria-hidden />
                  <span>
                    {t('components.native-chat.composer.worktreePickerBrowse', 'Choose folder…')}
                  </span>
                </Button>
              ) : (
                <span />
              )}
              {activeScopePinnedPath && onUnpin ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onUnpin(targetScope)}
                >
                  <PinOff className="size-3.5" aria-hidden />
                  <span>{unpinLabel}</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
