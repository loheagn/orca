import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { pdfExportErrorText } from '@/components/editor/markdown/export/pdf-export-error-copy'
import type { PngExportDestination } from '../../../../../../shared/document-preview/pdf-export-failure-copy'
import { getNativeChatReplyExportPayload } from './native-chat-reply-export-extract'
import type { NativeChatReplyExportFormat } from './native-chat-reply-export-html'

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

/** Export a rendered assistant reply DOM subtree as PDF (file) or PNG (clipboard by default, or file). */
export async function exportNativeChatReply(options: {
  root: HTMLElement | null
  markdown: string
  format: NativeChatReplyExportFormat
  pngDestination?: PngExportDestination
  timestamp?: number | null
  timestampLabel?: string | null
  author?: string
}): Promise<void> {
  const { format } = options
  const pngDestination: PngExportDestination = options.pngDestination ?? 'clipboard'
  const loadingMessage =
    format === 'pdf'
      ? translate('components.native-chat.share.exportingPdf', 'Exporting PDF…')
      : pngDestination === 'clipboard'
        ? translate('components.native-chat.share.copyingPng', 'Copying PNG…')
        : translate('components.native-chat.share.exportingPng', 'Exporting PNG…')
  const toastId = toast.loading(loadingMessage)

  try {
    const payload = await getNativeChatReplyExportPayload(options)
    if (!payload) {
      toast.error(translate('editor.pdfExport.errors.noContent', 'No content to export'), {
        id: toastId
      })
      return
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
        return
      }
      if (result.cancelled) {
        toast.dismiss(toastId)
        return
      }
      toast.error(formatExportError(format, result), { id: toastId })
      return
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
      return
    }
    if (result.cancelled) {
      toast.dismiss(toastId)
      return
    }
    toast.error(formatExportError(format, result), { id: toastId })
  } catch (error) {
    const fallback =
      format === 'pdf'
        ? translate('components.native-chat.share.exportPdfFailed', 'Failed to export PDF')
        : translate('components.native-chat.share.exportPngFailed', 'Failed to export PNG')
    toast.error(error instanceof Error ? error.message : fallback, { id: toastId })
  }
}
