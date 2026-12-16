import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileText, Image as ImageIcon, Layers, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel } from '@/components/ui/dialog-parts'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import type { NativeChatOlderPageResult } from '../../viewport/history/native-chat-pagination'
import { exportNativeChatConversationTurns } from './export-native-chat-reply'
import {
  buildExportableConversationTurns,
  findTurnKeyForMessage,
  type ExportableConversationTurn
} from './native-chat-conversation-export-turns'
import {
  resolveConversationExportMode,
  runConversationExport,
  runLoadAllEarlierTurns,
  type ConversationExportMode
} from './native-chat-conversation-export-runner'
import { NativeChatConversationExportTurnRow } from './NativeChatConversationExportTurnRow'
import {
  createNativeChatConversationExportController,
  NativeChatConversationExportContext,
  type ConversationExportRequest,
  type NativeChatConversationExportController
} from './native-chat-conversation-export-context'

export type NativeChatConversationExportScopeProps = {
  messages: readonly NativeChatMessage[]
  turnKeys: readonly (string | undefined)[]
  agentName: string
  hasMore: boolean
  loadingEarlier: boolean
  loadEarlier: () => Promise<NativeChatOlderPageResult>
  children: React.ReactNode
}

export type NativeChatConversationExportHostProps = Omit<
  NativeChatConversationExportScopeProps,
  'children'
> & {
  controller: NativeChatConversationExportController
}

/** Provides conversation export opening to reply Share buttons and hosts its dialog without re-rendering children. */
export function NativeChatConversationExportScope({
  children,
  ...hostProps
}: NativeChatConversationExportScopeProps): React.JSX.Element {
  const controller = useMemo(() => createNativeChatConversationExportController(), [])
  return (
    <NativeChatConversationExportContext.Provider value={controller}>
      {children}
      <NativeChatConversationExportDialogHost controller={controller} {...hostProps} />
    </NativeChatConversationExportContext.Provider>
  )
}

export function NativeChatConversationExportDialogHost(
  props: NativeChatConversationExportHostProps
): React.JSX.Element | null {
  const [request, setRequest] = useState<ConversationExportRequest | null>(null)
  const { controller } = props

  useEffect(() => controller.subscribe(setRequest), [controller])

  if (!request) {
    return null
  }

  return <NativeChatConversationExportDialog key={request.id} request={request} {...props} />
}

function NativeChatConversationExportDialog({
  request,
  controller,
  messages,
  turnKeys,
  agentName,
  hasMore,
  loadingEarlier,
  loadEarlier
}: NativeChatConversationExportHostProps & {
  request: ConversationExportRequest
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const turns = useMemo(
    () => buildExportableConversationTurns(messages, turnKeys, t),
    [messages, turnKeys, t]
  )
  const initialTurnKey = useMemo(
    () => findTurnKeyForMessage(turns, request.initialMessageId),
    [turns, request.initialMessageId]
  )
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(
    () => new Set(initialTurnKey ? [initialTurnKey] : [])
  )
  const [mode, setMode] = useState<ConversationExportMode>('png-clipboard')
  const [exporting, setExporting] = useState(false)
  const [loadingAll, setLoadingAll] = useState(false)
  const initialRowRef = useRef<HTMLLabelElement | null>(null)
  const latestRef = useRef({ hasMore, turns })
  useEffect(() => {
    latestRef.current = { hasMore, turns }
  })

  useEffect(() => {
    initialRowRef.current?.scrollIntoView({ block: 'center' })
  }, [])

  const selectedTurns = useMemo(
    () => turns.filter((turn) => selectedKeys.has(turn.turnKey)),
    [turns, selectedKeys]
  )
  const allLoadedSelected = turns.length > 0 && selectedTurns.length === turns.length
  const busy = exporting || loadingAll

  const toggleTurn = useCallback((turnKey: string) => {
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      if (next.has(turnKey)) {
        next.delete(turnKey)
      } else {
        next.add(turnKey)
      }
      return next
    })
  }, [])

  const toggleSelectAll = useCallback(() => {
    setSelectedKeys(allLoadedSelected ? new Set() : new Set(turns.map((turn) => turn.turnKey)))
  }, [allLoadedSelected, turns])

  const exportTurnSet = useCallback(
    async (targetTurns: readonly ExportableConversationTurn[]) => {
      const spec = resolveConversationExportMode(mode)
      return exportNativeChatConversationTurns({
        turns: targetTurns,
        format: spec.format,
        pngDestination: spec.pngDestination,
        agentLabel: agentName,
        userLabel: t('components.native-chat.share.userLabel', 'You'),
        summaryLabel: t('components.native-chat.share.turnSummary', '{{count}} turns', {
          count: targetTurns.length
        }),
        locale
      })
    },
    [agentName, locale, mode, t]
  )

  const handleExportSelected = useCallback(() => {
    if (busy || selectedTurns.length === 0) {
      return
    }
    void runConversationExport({
      run: () => exportTurnSet(selectedTurns),
      setExporting,
      onSuccess: () => controller.close()
    })
  }, [busy, controller, exportTurnSet, selectedTurns])

  const handleExportAll = useCallback(() => {
    if (busy || turns.length === 0) {
      return
    }
    void runConversationExport({
      run: async () => {
        const allTurns = await runLoadAllEarlierTurns({
          getLatest: () => latestRef.current,
          loadEarlier,
          setLoadingAll
        })
        return exportTurnSet(allTurns)
      },
      setExporting,
      onSuccess: () => controller.close()
    })
  }, [busy, controller, exportTurnSet, loadEarlier, turns.length])

  const modeOptions: readonly {
    value: ConversationExportMode
    label: string
    icon: React.JSX.Element
  }[] = [
    {
      value: 'png-clipboard',
      label: t('components.native-chat.share.copyPng', 'Copy as PNG'),
      icon: <ImageIcon className="size-3.5" />
    },
    {
      value: 'png-file',
      label: t('components.native-chat.share.savePng', 'Save as PNG'),
      icon: <Download className="size-3.5" />
    },
    {
      value: 'pdf',
      label: t('components.native-chat.share.exportPdf', 'Export as PDF'),
      icon: <FileText className="size-3.5" />
    }
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          controller.close()
        }
      }}
    >
      <DialogContent className="flex max-h-[82vh] flex-col sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {t('components.native-chat.share.dialogTitle', 'Export conversation')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'components.native-chat.share.dialogDescription',
              'Choose conversation turns to export, or export the entire session at once.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {t(
              'components.native-chat.share.selectedCount',
              '{{selected}} of {{total}} turns selected',
              { selected: selectedTurns.length, total: turns.length }
            )}
          </span>
          <div className="flex items-center gap-1.5">
            {hasMore ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={busy || loadingEarlier}
                onClick={() => void loadEarlier()}
              >
                {loadingEarlier ? <Loader2 className="mr-1 size-3 animate-spin" /> : null}
                {t('components.native-chat.share.loadEarlier', 'Load earlier')}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={busy || turns.length === 0}
              onClick={toggleSelectAll}
            >
              {allLoadedSelected
                ? t('components.native-chat.share.clearSelection', 'Clear')
                : t('components.native-chat.share.selectAll', 'Select all')}
            </Button>
          </div>
        </div>

        <div
          role="group"
          aria-label={t('components.native-chat.share.turnListLabel', 'Conversation turns')}
          className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1"
        >
          {turns.map((turn) => (
            <NativeChatConversationExportTurnRow
              key={turn.turnKey}
              turn={turn}
              checked={selectedKeys.has(turn.turnKey)}
              isInitial={turn.turnKey === initialTurnKey}
              busy={busy}
              agentName={agentName}
              locale={locale}
              rowRef={turn.turnKey === initialTurnKey ? initialRowRef : undefined}
              onToggle={toggleTurn}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/20 p-1">
          {modeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={busy}
              aria-pressed={mode === option.value}
              onClick={() => setMode(option.value)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                mode === option.value
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              {option.icon}
              <span>{option.label}</span>
            </button>
          ))}
        </div>

        <DialogFooter className="flex-wrap items-center justify-between sm:justify-between">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || turns.length === 0}
            onClick={handleExportAll}
          >
            {loadingAll ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Layers className="mr-1.5 size-3.5" />
            )}
            {loadingAll
              ? t('components.native-chat.share.loadingAllTurns', 'Loading all turns…')
              : t('components.native-chat.share.exportAllTurns', 'Export entire conversation')}
          </Button>
          <div className="flex items-center gap-2">
            <DialogCancel disabled={busy} onClick={() => controller.close()}>
              {t('components.native-chat.share.cancel', 'Cancel')}
            </DialogCancel>
            <Button
              type="button"
              size="sm"
              disabled={busy || selectedTurns.length === 0}
              onClick={handleExportSelected}
            >
              {exporting && !loadingAll ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : null}
              {t('components.native-chat.share.exportSelected', 'Export selected ({{count}})', {
                count: selectedTurns.length
              })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
