import type { PngExportDestination } from '../../../../../../shared/document-preview/pdf-export-failure-copy'
import type { NativeChatOlderPageResult } from '../../viewport/history/native-chat-pagination'
import type { NativeChatReplyExportFormat } from './native-chat-reply-export-html'
import type { ExportableConversationTurn } from './native-chat-conversation-export-turns'

export type ConversationExportMode = 'png-clipboard' | 'png-file' | 'pdf'

const MAX_LOAD_ALL_PAGES = 50

export function resolveConversationExportMode(mode: ConversationExportMode): {
  format: NativeChatReplyExportFormat
  pngDestination?: PngExportDestination
} {
  if (mode === 'pdf') {
    return { format: 'pdf' }
  }
  return { format: 'png', pngDestination: mode === 'png-file' ? 'file' : 'clipboard' }
}

function waitForCommitFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}

export async function runLoadAllEarlierTurns(options: {
  getLatest: () => {
    hasMore: boolean
    turns: readonly ExportableConversationTurn[]
  }
  loadEarlier: () => Promise<NativeChatOlderPageResult>
  setLoadingAll: (value: boolean) => void
}): Promise<readonly ExportableConversationTurn[]> {
  const { getLatest, loadEarlier, setLoadingAll } = options
  if (!getLatest().hasMore) {
    return getLatest().turns
  }
  setLoadingAll(true)
  try {
    for (let page = 0; page < MAX_LOAD_ALL_PAGES && getLatest().hasMore; page += 1) {
      const result = await loadEarlier()
      if (result !== 'applied') {
        break
      }
      await waitForCommitFrame()
    }
    return getLatest().turns
  } finally {
    setLoadingAll(false)
  }
}

export async function runConversationExport(options: {
  run: () => Promise<boolean>
  setExporting: (value: boolean) => void
  onSuccess: () => void
}): Promise<void> {
  const { run, setExporting, onSuccess } = options
  setExporting(true)
  try {
    const succeeded = await run()
    if (succeeded) {
      onSuccess()
    }
  } finally {
    setExporting(false)
  }
}

export function formatConversationPickerTime(timestamp: number | null, locale: string): string {
  if (timestamp === null || !Number.isFinite(timestamp)) {
    return ''
  }
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date)
  } catch {
    return ''
  }
}
