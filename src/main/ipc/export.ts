import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { writeFile } from 'node:fs/promises'
import { ExportTimeoutError, htmlToPdf } from '../lib/html-to-pdf'
import { htmlToPng } from '../lib/html-to-png'
import { abortWhenRendererGone } from './renderer-requests/renderer-lifetime-abort'
import { sliceAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'
import {
  pdfExportFailure,
  type PdfExportResult
} from '../../shared/document-preview/pdf-export-failure-copy'

export type ExportHtmlToPdfArgs = {
  html: string
  title: string
}

export type ExportHtmlToPngArgs = {
  html: string
  title: string
  width?: number
}

export type ExportHtmlToPdfResult = PdfExportResult

async function saveExportedHtmlFile(
  event: IpcMainInvokeEvent,
  options: {
    html: string
    title: string
    extension: 'pdf' | 'png'
    filterName: string
    render: (signal: AbortSignal) => Promise<Buffer>
  }
): Promise<PdfExportResult> {
  const { html, title, extension, filterName, render } = options
  if (!html.trim()) {
    return pdfExportFailure('noContent')
  }

  const lifetime = abortWhenRendererGone(event.sender)
  try {
    const buffer = await render(lifetime.signal)
    lifetime.signal.throwIfAborted()

    // Keep long titles and Windows-forbidden characters out of suggested save filenames.
    const sanitizedTitle =
      sliceAtCodeUnitLimit(title.replace(/[/\\:*?"<>|]/g, '_'), 100) || 'export'
    const defaultFilename = `${sanitizedTitle}.${extension}`

    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const dialogOptions = {
      defaultPath: defaultFilename,
      filters: [{ name: filterName, extensions: [extension] }]
    }
    const { canceled, filePath } = parent
      ? await dialog.showSaveDialog(parent, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions)

    lifetime.signal.throwIfAborted()
    if (canceled || !filePath) {
      return { success: false, cancelled: true }
    }

    lifetime.dispose()
    await writeFile(filePath, buffer)
    return { success: true, filePath }
  } catch (error) {
    if (lifetime.signal.aborted) {
      return { success: false, cancelled: true }
    }
    if (error instanceof ExportTimeoutError) {
      return pdfExportFailure('timedOut')
    }
    return error instanceof Error
      ? { success: false, error: error.message }
      : pdfExportFailure('failed')
  } finally {
    lifetime.dispose()
  }
}

export function registerExportHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('export:html-to-pdf')
    ipcMain.removeHandler('export:html-to-png')
  }
  ipc.handle(
    'export:html-to-pdf',
    (event, args: ExportHtmlToPdfArgs): Promise<ExportHtmlToPdfResult> =>
      saveExportedHtmlFile(event, {
        html: args.html,
        title: args.title,
        extension: 'pdf',
        filterName: 'PDF',
        render: (signal) => htmlToPdf(args.html, signal)
      })
  )
  ipc.handle(
    'export:html-to-png',
    (event, args: ExportHtmlToPngArgs): Promise<ExportHtmlToPdfResult> =>
      saveExportedHtmlFile(event, {
        html: args.html,
        title: args.title,
        extension: 'png',
        filterName: 'PNG',
        render: (signal) => htmlToPng(args.html, { width: args.width }, signal)
      })
  )
}
