import {
  buildReplyExportCss,
  resolveReplyExportPalette,
  type NativeChatReplyExportFormat,
  type NativeChatReplyExportTheme
} from './native-chat-reply-export-css'

export type { NativeChatReplyExportFormat, NativeChatReplyExportTheme }

export type BuildNativeChatReplyExportHtmlArgs = {
  title: string
  renderedHtml: string
  format: NativeChatReplyExportFormat
  /** Live app color scheme when the DOM was captured (preserves Shiki and Mermaid contrast). */
  sourceTheme: NativeChatReplyExportTheme
  meta?: {
    author?: string
    timestamp?: string
  }
  /** Optional stylesheet rules (for example KaTeX rules when the reply renders math). */
  extraCss?: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Build a self-contained HTML document for exporting a single assistant reply to PDF or PNG. */
export function buildNativeChatReplyExportHtml(args: BuildNativeChatReplyExportHtmlArgs): string {
  const title = escapeHtml(args.title || 'Orca Reply')
  const palette = resolveReplyExportPalette(args.format, args.sourceTheme)
  const css = buildReplyExportCss(args.format, palette)
  const author = args.meta?.author?.trim()
  const timestamp = args.meta?.timestamp?.trim()
  const metaHtml =
    author || timestamp
      ? `<header class="orca-export-meta">${
          author
            ? `<span class="orca-export-meta-author">${escapeHtml(author)}</span>`
            : '<span></span>'
        }${timestamp ? `<span>${escapeHtml(timestamp)}</span>` : ''}</header>`
      : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http: file:; style-src 'unsafe-inline'; font-src data: https: file:;" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>${css}${args.extraCss ? `\n${args.extraCss}` : ''}</style>
</head>
<body>
<article class="orca-export-root">
${metaHtml}
<div class="orca-export-body">
${args.renderedHtml}
</div>
</article>
</body>
</html>`
}
