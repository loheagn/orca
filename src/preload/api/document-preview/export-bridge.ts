import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import type {
  PdfExportResult,
  PngExportDestination,
  PngExportResult
} from '../../../shared/document-preview/pdf-export-failure-copy'

export const exportApi = {
  htmlToPdf: (args: { html: string; title: string }): Promise<PdfExportResult> =>
    ipcRenderer.invoke('export:html-to-pdf', args),
  htmlToPng: (args: {
    html: string
    title: string
    width?: number
    destination?: PngExportDestination
  }): Promise<PngExportResult> => ipcRenderer.invoke('export:html-to-png', args)
} satisfies PreloadApi['export']
