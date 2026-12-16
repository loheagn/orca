import { useCallback, useEffect, useState } from 'react'
import {
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessagesSquare,
  Share2
} from 'lucide-react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { PngExportDestination } from '../../../../../../shared/document-preview/pdf-export-failure-copy'
import { useNativeChatMessageTimeLabel } from '../rows/NativeChatMessageTimestamp'
import { exportNativeChatReply } from './export-native-chat-reply'
import type { NativeChatReplyExportFormat } from './native-chat-reply-export-html'
import { useNativeChatConversationExport } from './native-chat-conversation-export-context'

async function runReplyExport(
  options: Parameters<typeof exportNativeChatReply>[0],
  setExporting: (value: boolean) => void
): Promise<void> {
  try {
    await exportNativeChatReply(options)
  } finally {
    setExporting(false)
  }
}

/** Share button in a reply's action bar: copies PNG by default, or saves PNG / PDF locally. */
export function NativeChatShareAction({
  getExportRoot,
  messageId,
  markdown,
  timestamp,
  author,
  onActiveChange,
  className
}: {
  getExportRoot: () => HTMLElement | null
  messageId?: string
  markdown: string
  timestamp: number | null
  author?: string
  onActiveChange?: (active: boolean) => void
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const timestampLabel = useNativeChatMessageTimeLabel(timestamp)
  const conversationExport = useNativeChatConversationExport()
  const [menuOpen, setMenuOpen] = useState(false)
  const [exporting, setExporting] = useState(false)

  const active = menuOpen || exporting
  useEffect(() => {
    onActiveChange?.(active)
    return () => {
      if (active) {
        onActiveChange?.(false)
      }
    }
  }, [active, onActiveChange])

  const handleExport = useCallback(
    async (format: NativeChatReplyExportFormat, pngDestination?: PngExportDestination) => {
      if (exporting) {
        return
      }
      setMenuOpen(false)
      setExporting(true)
      await runReplyExport(
        {
          root: getExportRoot(),
          markdown,
          format,
          pngDestination,
          timestamp,
          timestampLabel,
          author
        },
        setExporting
      )
    },
    [author, exporting, getExportRoot, markdown, timestamp, timestampLabel]
  )

  if (isWebClientLocation()) {
    return null
  }

  const label = t('components.native-chat.share.action', 'Share')

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <Tooltip open={menuOpen ? false : undefined}>
        <TooltipTrigger asChild aria-describedby={undefined}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-native-chat-share-action=""
              disabled={exporting}
              aria-label={label}
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-md text-chat-hint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                className
              )}
            >
              {exporting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Share2 className="size-3.5" />
              )}
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="top" align="start" sideOffset={6} density="compact">
        <DropdownMenuItem
          disabled={exporting}
          onSelect={() => {
            void handleExport('png', 'clipboard')
          }}
        >
          <ImageIcon className="size-3.5" />
          <span>{t('components.native-chat.share.copyPng', 'Copy as PNG')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={exporting}
          onSelect={() => {
            void handleExport('png', 'file')
          }}
        >
          <Download className="size-3.5" />
          <span>{t('components.native-chat.share.savePng', 'Save as PNG')}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={exporting}
          onSelect={() => {
            void handleExport('pdf')
          }}
        >
          <FileText className="size-3.5" />
          <span>{t('components.native-chat.share.exportPdf', 'Export as PDF')}</span>
        </DropdownMenuItem>
        {conversationExport ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={exporting}
              onSelect={() => {
                setMenuOpen(false)
                conversationExport.open(messageId)
              }}
            >
              <MessagesSquare className="size-3.5" />
              <span>{t('components.native-chat.share.moreTurns', 'More turns…')}</span>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
