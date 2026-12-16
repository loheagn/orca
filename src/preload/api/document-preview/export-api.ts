import type {
  PdfExportResult,
  PngExportDestination,
  PngExportResult
} from '../../../shared/document-preview/pdf-export-failure-copy'

export type ExportApi = {
  htmlToPdf: (args: { html: string; title: string }) => Promise<PdfExportResult>
  htmlToPng: (args: {
    html: string
    title: string
    width?: number
    destination?: PngExportDestination
  }) => Promise<PngExportResult>
}
