import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { pdfExportErrorText } from '@/components/editor/markdown/export/pdf-export-error-copy'
import type { PngExportDestination } from '../../../../../../shared/document-preview/pdf-export-failure-copy'
import { getNativeChatReplyExportPayload } from './native-chat-reply-export-extract'
import type { NativeChatReplyExportFormat } from './native-chat-reply-export-html'
import { buildNativeChatConversationExportPayload } from './native-chat-conversation-export-html'
import type { ExportableConversationTurn } from './native-chat-conversation-export-turns'

const REPLY_PNG_EXPORT_WIDTH = 760

function formatExportError(
  format: NativeChatReplyExportFormat,
  result: { error?: string; errorCode?: unknown }
): string {
  if (format === 'png' && result.errorCode === 'failed') {
    return translate('components.native-chat.share.exportPngFailed', 'Failed to export PNG')
  }
  return pdfExportErrorText(result)
}

async function runExportBridge(options: {
  format: NativeChatReplyExportFormat
  pngDestination?: PngExportDestination
  buildPayload: () => Promise<{ title: string; html: string } | null>
}): Promise<boolean> {
  const { format, buildPayload } = options
  const pngDestination: PngExportDestination = options.pngDestination ?? 'clipboard'
  const loadingMessage =
    format === 'pdf'
      ? translate('components.native-chat.share.exportingPdf', 'Exporting PDF…')
      : pngDestination === 'clipboard'
        ? translate('components.native-chat.share.copyingPng', 'Copying PNG…')
        : translate('components.native-chat.share.exportingPng', 'Exporting PNG…')
  const toastId = toast.loading(loadingMessage)

  try {
    const payload = await buildPayload()
    if (!payload) {
      toast.error(translate('editor.pdfExport.errors.noContent', 'No content to export'), {
        id: toastId
      })
      return false
    }

    if (format === 'pdf') {
      const result = await window.api.export.htmlToPdf({
        html: payload.html,
        title: payload.title
      })
      if (result.success) {
        toast.success(
          translate('components.native-chat.share.exportedTo', 'Exported to {{value0}}', {
            value0: result.filePath
          }),
          { id: toastId }
        )
        return true
      }
      if (result.cancelled) {
        toast.dismiss(toastId)
        return false
      }
      toast.error(formatExportError(format, result), { id: toastId })
      return false
    }

    const result = await window.api.export.htmlToPng({
      html: payload.html,
      title: payload.title,
      width: REPLY_PNG_EXPORT_WIDTH,
      destination: pngDestination
    })

    if (result.success) {
      if (result.destination === 'clipboard') {
        toast.success(
          translate('components.native-chat.share.copiedPng', 'Copied PNG to clipboard'),
          { id: toastId }
        )
      } else {
        toast.success(
          translate('components.native-chat.share.exportedTo', 'Exported to {{value0}}', {
            value0: result.filePath
          }),
          { id: toastId }
        )
      }
      return true
    }
    if (result.cancelled) {
      toast.dismiss(toastId)
      return false
    }
    toast.error(formatExportError(format, result), { id: toastId })
    return false
  } catch (error) {
    const fallback =
      format === 'pdf'
        ? translate('components.native-chat.share.exportPdfFailed', 'Failed to export PDF')
        : translate('components.native-chat.share.exportPngFailed', 'Failed to export PNG')
    toast.error(error instanceof Error ? error.message : fallback, { id: toastId })
    return false
  }
}

/** Export a rendered assistant reply DOM subtree as PDF (file) or PNG (clipboard by default, or file). */
export async function exportNativeChatReply(options: {
  root: HTMLElement | null
  markdown: string
  format: NativeChatReplyExportFormat
  pngDestination?: PngExportDestination
  timestamp?: number | null
  timestampLabel?: string | null
  author?: string
}): Promise<boolean> {
  return runExportBridge({
    format: options.format,
    pngDestination: options.pngDestination,
    buildPayload: () => getNativeChatReplyExportPayload(options)
  })
}

/** Export one or more selected conversation turns as PDF or PNG. */
export async function exportNativeChatConversationTurns(options: {
  turns: readonly ExportableConversationTurn[]
  format: NativeChatReplyExportFormat
  pngDestination?: PngExportDestination
  agentLabel: string
  userLabel: string
  summaryLabel: string
  locale?: string
}): Promise<boolean> {
  return runExportBridge({
    format: options.format,
    pngDestination: options.pngDestination,
    buildPayload: async () =>
      buildNativeChatConversationExportPayload({
        turns: options.turns,
        format: options.format,
        agentLabel: options.agentLabel,
        userLabel: options.userLabel,
        summaryLabel: options.summaryLabel,
        locale: options.locale
      })
  })
}
