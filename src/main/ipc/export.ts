import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { ExportTimeoutError, htmlToPdf } from '../lib/html-to-pdf'
import { htmlToPng } from '../lib/html-to-png'
import { writeClipboardPng } from '../window/clipboard/clipboard-formats'
import { abortWhenRendererGone } from './renderer-requests/renderer-lifetime-abort'
import { sliceAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'
import {
  pdfExportFailure,
  type PdfExportResult,
  type PngExportDestination,
  type PngExportResult
} from '../../shared/document-preview/pdf-export-failure-copy'

export const DEFAULT_EXPORT_DIR_NAME = 'Orca Exports'

export type ExportHtmlToPdfArgs = {
  html: string
  title: string
}

export type ExportHtmlToPngArgs = {
  html: string
  title: string
  width?: number
  destination?: PngExportDestination
}

export type ExportHtmlToPdfResult = PdfExportResult

/** Dedicated folder for saved PDF/PNG exports so save dialogs never drop files into a git worktree. */
export function resolveDefaultExportDirectory(): string {
  for (const key of ['downloads', 'documents', 'home'] as const) {
    try {
      const base = app.getPath(key)
      if (base) {
        return path.join(base, DEFAULT_EXPORT_DIR_NAME)
      }
    } catch {
      // Try the next OS directory when an environment has no Downloads/Documents mapping.
    }
  }
  return ''
}

async function resolveDefaultExportPath(filename: string): Promise<string> {
  const exportDir = resolveDefaultExportDirectory()
  if (!exportDir) {
    return filename
  }
  try {
    await mkdir(exportDir, { recursive: true })
    return path.join(exportDir, filename)
  } catch {
    return filename
  }
}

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
    const defaultPath = await resolveDefaultExportPath(defaultFilename)
    lifetime.signal.throwIfAborted()

    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const dialogOptions = {
      defaultPath,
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

async function copyExportedPngToClipboard(
  event: IpcMainInvokeEvent,
  args: ExportHtmlToPngArgs
): Promise<PngExportResult> {
  if (!args.html.trim()) {
    return pdfExportFailure('noContent')
  }

  const lifetime = abortWhenRendererGone(event.sender)
  try {
    const buffer = await htmlToPng(args.html, { width: args.width }, lifetime.signal)
    lifetime.signal.throwIfAborted()
    lifetime.dispose()
    await writeClipboardPng(buffer)
    return { success: true, destination: 'clipboard' }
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
    async (event, args: ExportHtmlToPngArgs): Promise<PngExportResult> => {
      const destination = args.destination ?? 'clipboard'
      if (destination === 'clipboard') {
        return copyExportedPngToClipboard(event, args)
      }
      const saved = await saveExportedHtmlFile(event, {
        html: args.html,
        title: args.title,
        extension: 'png',
        filterName: 'PNG',
        render: (signal) => htmlToPng(args.html, { width: args.width }, signal)
      })
      if (saved.success) {
        return { success: true, destination: 'file', filePath: saved.filePath }
      }
      return saved
    }
  )
}
