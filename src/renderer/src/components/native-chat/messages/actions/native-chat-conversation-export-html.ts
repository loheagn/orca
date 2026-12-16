import { Marked, Renderer } from 'marked'
import { getCodeFenceLanguageLabel } from '../../markdown/code/code-fence-language-label'
import {
  buildReplyExportCss,
  resolveReplyExportPalette,
  type ExportPalette,
  type NativeChatReplyExportFormat,
  type NativeChatReplyExportTheme
} from './native-chat-reply-export-css'
import {
  deriveNativeChatReplyExportTitle,
  detectCurrentColorScheme
} from './native-chat-reply-export-extract'
import type { ExportableConversationTurn } from './native-chat-conversation-export-turns'

export type ConversationExportPayload = {
  title: string
  html: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim()
  if (!trimmed) {
    return false
  }
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return true
  }
  return /^(?:https?:|mailto:)/i.test(trimmed)
}

function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim()
  if (!trimmed) {
    return false
  }
  return /^(?:https?:|data:image\/)/i.test(trimmed)
}

function createConversationMarkdownRenderer(): Marked {
  const renderer = new Renderer()
  // Escape raw HTML blocks/tags as plain text (matching NativeChatMarkdown's unknownHtmlAsText).
  renderer.html = ({ text }) => escapeHtml(text)
  renderer.code = ({ text, lang }) => {
    const cleanLang = lang?.trim().split(/\s+/)[0] ?? ''
    const escapedCode = escapeHtml(text)
    if (cleanLang) {
      const label = escapeHtml(getCodeFenceLanguageLabel(cleanLang))
      return `<div data-native-chat-code-block=""><div><span>${label}</span></div><pre><code>${escapedCode}</code></pre></div>`
    }
    return `<pre><code>${escapedCode}</code></pre>`
  }
  renderer.link = function ({ href, title, tokens }) {
    const label = this.parser.parseInline(tokens)
    if (!href || !isSafeLinkHref(href)) {
      return label
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<a href="${escapeHtml(href)}"${titleAttr}>${label}</a>`
  }
  renderer.image = ({ href, title, text }) => {
    if (!href || !isSafeImageSrc(href)) {
      return escapeHtml(text || href || '')
    }
    const altAttr = escapeHtml(text || '')
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<img src="${escapeHtml(href)}" alt="${altAttr}"${titleAttr} />`
  }
  return new Marked({ gfm: true, breaks: false, async: false, renderer })
}

const conversationMarked = createConversationMarkdownRenderer()

function renderSafeMarkdownHtml(markdown: string): string {
  const raw = conversationMarked.parse(markdown)
  return typeof raw === 'string' ? raw : ''
}

function formatTurnTimestamp(timestamp: number | null, locale?: string): string {
  if (timestamp === null || !Number.isFinite(timestamp)) {
    return ''
  }
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}

function buildConversationTurnCss(palette: ExportPalette, isDarkSurface: boolean): string {
  const userCardBg = isDarkSurface ? '#222227' : '#f4f6f9'
  const userCardBorder = isDarkSurface ? '#33333b' : '#dfe4ea'
  return `
.orca-export-conversation-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  margin-bottom: 20px;
  border-bottom: 1px solid ${palette.border};
}
.orca-export-conversation-title {
  font-size: 16px;
  font-weight: 600;
  color: ${palette.fg};
  margin: 0;
}
.orca-export-conversation-summary {
  font-size: 12px;
  color: ${palette.muted};
  white-space: nowrap;
}
.orca-export-turn {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.orca-export-turn + .orca-export-turn {
  margin-top: 22px;
  padding-top: 22px;
  border-top: 1px solid ${palette.border};
}
.orca-export-turn-user {
  background: ${userCardBg};
  border: 1px solid ${userCardBorder};
  border-radius: 10px;
  padding: 12px 15px;
}
.orca-export-role-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  line-height: 1.3;
  color: ${palette.muted};
}
.orca-export-role-label {
  font-weight: 600;
  color: ${palette.fg};
}
.orca-export-turn-assistant {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.orca-export-assistant-part + .orca-export-assistant-part {
  margin-top: 10px;
}
@media print {
  .orca-export-turn-user { page-break-inside: avoid; }
}
`
}

/** Build a standalone PDF/PNG HTML document from one or more selected conversation turns. */
export function buildNativeChatConversationExportPayload(options: {
  turns: readonly ExportableConversationTurn[]
  format: NativeChatReplyExportFormat
  agentLabel: string
  userLabel: string
  summaryLabel: string
  locale?: string
  sourceTheme?: NativeChatReplyExportTheme
}): ConversationExportPayload | null {
  const { turns, format, agentLabel, userLabel, summaryLabel, locale } = options
  if (turns.length === 0) {
    return null
  }

  const sourceTheme = options.sourceTheme ?? detectCurrentColorScheme()
  // For multi-turn exports rendered fresh from Markdown, PDF always uses clean light paper & code.
  const effectiveTheme: NativeChatReplyExportTheme = format === 'pdf' ? 'light' : sourceTheme
  const palette = resolveReplyExportPalette(format, effectiveTheme)
  const baseCss = buildReplyExportCss(format, palette)
  const conversationCss = buildConversationTurnCss(palette, effectiveTheme === 'dark')

  const firstTurn = turns[0]
  const titleSeed = firstTurn?.userText || firstTurn?.assistantTexts[0] || ''
  const title = deriveNativeChatReplyExportTitle(titleSeed, firstTurn?.timestamp)

  const turnsHtml = turns
    .map((turn) => {
      const blocks: string[] = []
      if (turn.userText) {
        const userTime = formatTurnTimestamp(turn.timestamp, locale)
        const userTimeSpan = userTime ? `<span>${escapeHtml(userTime)}</span>` : ''
        blocks.push(
          `<section class="orca-export-turn-user"><div class="orca-export-role-row"><span class="orca-export-role-label">${escapeHtml(userLabel)}</span>${userTimeSpan}</div><div class="orca-export-body">${renderSafeMarkdownHtml(turn.userText)}</div></section>`
        )
      }
      if (turn.assistantTexts.length > 0) {
        const replyTime = formatTurnTimestamp(turn.replyTimestamp ?? turn.timestamp, locale)
        const replyTimeSpan = replyTime ? `<span>${escapeHtml(replyTime)}</span>` : ''
        const partsHtml = turn.assistantTexts
          .map(
            (part) =>
              `<div class="orca-export-assistant-part orca-export-body">${renderSafeMarkdownHtml(part)}</div>`
          )
          .join('\n')
        blocks.push(
          `<section class="orca-export-turn-assistant"><div class="orca-export-role-row"><span class="orca-export-role-label">${escapeHtml(agentLabel)}</span>${replyTimeSpan}</div>${partsHtml}</section>`
        )
      }
      return `<div class="orca-export-turn">\n${blocks.join('\n')}\n</div>`
    })
    .join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http: file:; style-src 'unsafe-inline'; font-src data: https: file:;" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>${baseCss}\n${conversationCss}</style>
</head>
<body>
<article class="orca-export-root">
<header class="orca-export-conversation-header">
  <h1 class="orca-export-conversation-title">${escapeHtml(title)}</h1>
  <span class="orca-export-conversation-summary">${escapeHtml(summaryLabel)}</span>
</header>
${turnsHtml}
</article>
</body>
</html>`

  return { title, html }
}
