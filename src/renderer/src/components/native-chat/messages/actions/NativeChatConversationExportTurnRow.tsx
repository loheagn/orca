import { Checkbox } from '@/components/ui/checkbox'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ExportableConversationTurn } from './native-chat-conversation-export-turns'
import { formatConversationPickerTime } from './native-chat-conversation-export-runner'

export function NativeChatConversationExportTurnRow({
  turn,
  checked,
  isInitial,
  busy,
  agentName,
  locale,
  rowRef,
  onToggle
}: {
  turn: ExportableConversationTurn
  checked: boolean
  isInitial: boolean
  busy: boolean
  agentName: string
  locale: string
  rowRef?: React.Ref<HTMLLabelElement>
  onToggle: (turnKey: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const timeLabel = formatConversationPickerTime(turn.timestamp, locale)
  return (
    <label
      ref={rowRef}
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors',
        checked
          ? 'border-primary/50 bg-accent/40'
          : 'border-border/70 bg-muted/20 hover:bg-accent/30',
        busy && 'pointer-events-none opacity-60'
      )}
    >
      <Checkbox
        checked={checked}
        disabled={busy}
        onCheckedChange={() => onToggle(turn.turnKey)}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">#{turn.index}</span>
            {isInitial ? (
              <span className="rounded bg-accent px-1.5 py-0.5 text-2xs text-accent-foreground">
                {t('components.native-chat.share.currentTurn', 'Current')}
              </span>
            ) : null}
          </div>
          {timeLabel ? <span className="tabular-nums">{timeLabel}</span> : null}
        </div>
        {turn.userPreview ? (
          <p className="truncate text-xs text-foreground">
            <span className="mr-1 font-medium text-muted-foreground">
              {t('components.native-chat.share.userLabel', 'You')}:
            </span>
            {turn.userPreview}
          </p>
        ) : null}
        {turn.assistantPreview ? (
          <p className="truncate text-xs text-muted-foreground">
            <span className="mr-1 font-medium">{agentName}:</span>
            {turn.assistantPreview}
          </p>
        ) : null}
      </div>
    </label>
  )
}
