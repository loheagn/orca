import { useCallback, useEffect, useState } from 'react'
import { FileText, Image as ImageIcon, Loader2, Share2 } from 'lucide-react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNativeChatMessageTimeLabel } from '../rows/NativeChatMessageTimestamp'
import { exportNativeChatReply } from './export-native-chat-reply'
import type { NativeChatReplyExportFormat } from './native-chat-reply-export-html'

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

/** Share button in a reply's action bar: exports this single reply as PDF or PNG. */
export function NativeChatShareAction({
  getExportRoot,
  markdown,
  timestamp,
  author,
  onActiveChange,
  className
}: {
  getExportRoot: () => HTMLElement | null
  markdown: string
  timestamp: number | null
  author?: string
  onActiveChange?: (active: boolean) => void
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const timestampLabel = useNativeChatMessageTimeLabel(timestamp)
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
    async (format: NativeChatReplyExportFormat) => {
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
            void handleExport('pdf')
          }}
        >
          <FileText className="size-3.5" />
          <span>{t('components.native-chat.share.exportPdf', 'Export as PDF')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={exporting}
          onSelect={() => {
            void handleExport('png')
          }}
        >
          <ImageIcon className="size-3.5" />
          <span>{t('components.native-chat.share.exportPng', 'Export as PNG')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
