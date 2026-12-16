export type NativeChatReplyExportFormat = 'pdf' | 'png'
export type NativeChatReplyExportTheme = 'light' | 'dark'

export type ExportPalette = {
  pageBg: string
  fg: string
  muted: string
  border: string
  link: string
  inlineCodeBg: string
  inlineCodeBorder: string
  inlineCodeFg: string
  codeBg: string
  codeHeaderBg: string
  codeBorder: string
  codeFg: string
  codeHeaderFg: string
  tableHeaderBg: string
  blockquoteBorder: string
  blockquoteFg: string
  calloutNote: string
  calloutTip: string
  calloutImportant: string
  calloutWarning: string
  calloutCaution: string
}

const LIGHT_PALETTE: ExportPalette = {
  pageBg: '#ffffff',
  fg: '#1f2328',
  muted: '#57606a',
  border: '#d0d7de',
  link: '#0969da',
  inlineCodeBg: '#f3f4f6',
  inlineCodeBorder: '#e2e6eb',
  inlineCodeFg: '#1f2328',
  codeBg: '#f6f8fa',
  codeHeaderBg: '#eef1f5',
  codeBorder: '#d0d7de',
  codeFg: '#1f2328',
  codeHeaderFg: '#57606a',
  tableHeaderBg: '#f6f8fa',
  blockquoteBorder: '#d0d7de',
  blockquoteFg: '#57606a',
  calloutNote: '#0969da',
  calloutTip: '#1a7f37',
  calloutImportant: '#8250df',
  calloutWarning: '#9a6700',
  calloutCaution: '#cf222e'
}

const DARK_PALETTE: ExportPalette = {
  pageBg: '#171717',
  fg: '#e5e5e5',
  muted: '#a1a1aa',
  border: '#303034',
  link: '#60a5fa',
  inlineCodeBg: '#252529',
  inlineCodeBorder: '#35353a',
  inlineCodeFg: '#e4e4e7',
  codeBg: '#1e1e22',
  codeHeaderBg: '#25252a',
  codeBorder: '#323238',
  codeFg: '#e4e4e7',
  codeHeaderFg: '#a1a1aa',
  tableHeaderBg: '#222226',
  blockquoteBorder: '#3f3f46',
  blockquoteFg: '#a1a1aa',
  calloutNote: '#60a5fa',
  calloutTip: '#4ade80',
  calloutImportant: '#c084fc',
  calloutWarning: '#facc15',
  calloutCaution: '#f87171'
}

export function resolveReplyExportPalette(
  format: NativeChatReplyExportFormat,
  sourceTheme: NativeChatReplyExportTheme
): ExportPalette {
  if (format === 'png') {
    return sourceTheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE
  }
  // PDF uses light paper; keep dark surfaces on highlighted code blocks captured from dark mode
  // so Shiki's dark-theme inline token colors retain full contrast.
  if (sourceTheme === 'dark') {
    return {
      ...LIGHT_PALETTE,
      codeBg: DARK_PALETTE.codeBg,
      codeHeaderBg: DARK_PALETTE.codeHeaderBg,
      codeBorder: DARK_PALETTE.codeBorder,
      codeFg: DARK_PALETTE.codeFg,
      codeHeaderFg: DARK_PALETTE.codeHeaderFg
    }
  }
  return LIGHT_PALETTE
}

export function buildReplyExportCss(
  format: NativeChatReplyExportFormat,
  palette: ExportPalette
): string {
  const rootPadding = format === 'png' ? '28px 32px' : '0'
  return `
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: ${palette.pageBg};
  color: ${palette.fg};
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB",
    "Microsoft YaHei", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
  font-size: 14px;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.orca-export-root {
  padding: ${rootPadding};
  max-width: 100%;
  background: ${palette.pageBg};
  color: ${palette.fg};
  overflow-wrap: break-word;
}
.orca-export-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid ${palette.border};
  font-size: 12px;
  line-height: 1.4;
  color: ${palette.muted};
}
.orca-export-meta-author { font-weight: 600; color: ${palette.fg}; }
.orca-export-body > :first-child { margin-top: 0; }
.orca-export-body > :last-child { margin-bottom: 0; }
.orca-export-body :is(h1, h2, h3, h4, h5, h6) {
  font-weight: 600;
  line-height: 1.3;
  margin-top: 1.35em;
  margin-bottom: 0.5em;
  color: ${palette.fg};
}
.orca-export-body h1 { font-size: 1.55em; }
.orca-export-body h2 { font-size: 1.3em; }
.orca-export-body h3 { font-size: 1.12em; }
.orca-export-body h4 { font-size: 1em; }
.orca-export-body :is(p, blockquote, ul, ol, table) { margin-top: 0; margin-bottom: 0.85em; }
.orca-export-body :is(strong, b) { font-weight: 600; }
.orca-export-body a {
  color: ${palette.link};
  text-decoration: underline;
  text-underline-offset: 0.22em;
  overflow-wrap: anywhere;
}
.orca-export-body a :is(code, strong) { color: inherit; }
.orca-export-body blockquote {
  padding: 0.1em 1em;
  color: ${palette.blockquoteFg};
  border-left: 3px solid ${palette.blockquoteBorder};
}
.orca-export-body [data-callout] {
  margin: 0 0 1em;
  padding: 0.1em 1em;
  border-left: 3px solid var(--callout);
}
.orca-export-body [data-callout] > :first-child {
  display: flex;
  align-items: center;
  gap: 0.4em;
  margin-bottom: 0.25em;
  color: var(--callout);
  font-weight: 600;
}
.orca-export-body [data-callout] > :first-child svg { width: 1em; height: 1em; }
.orca-export-body [data-callout="note"] { --callout: ${palette.calloutNote}; }
.orca-export-body [data-callout="tip"] { --callout: ${palette.calloutTip}; }
.orca-export-body [data-callout="important"] { --callout: ${palette.calloutImportant}; }
.orca-export-body [data-callout="warning"] { --callout: ${palette.calloutWarning}; }
.orca-export-body [data-callout="caution"] { --callout: ${palette.calloutCaution}; }
.orca-export-body :is(code, pre) {
  font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", ui-monospace, monospace;
}
.orca-export-body :not(pre) > code {
  background: ${palette.inlineCodeBg};
  border: 1px solid ${palette.inlineCodeBorder};
  color: ${palette.inlineCodeFg};
  padding: 0.08em 0.36em;
  border-radius: 5px;
  font-size: 0.88em;
  overflow-wrap: anywhere;
}
.orca-export-body [data-native-chat-code-block] {
  margin: 0.9em 0;
  border: 1px solid ${palette.codeBorder};
  border-radius: 8px;
  background: ${palette.codeBg};
  color: ${palette.codeFg};
  overflow: hidden;
}
.orca-export-body [data-native-chat-code-block] > div:first-child {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: ${palette.codeHeaderBg};
  border-bottom: 1px solid ${palette.codeBorder};
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 12px;
  line-height: 1.3;
  color: ${palette.codeHeaderFg};
}
.orca-export-body pre {
  margin: 0 0 0.9em;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid ${palette.codeBorder};
  background: ${palette.codeBg};
  color: ${palette.codeFg};
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  overflow: visible;
}
.orca-export-body [data-native-chat-code-block] pre {
  margin: 0;
  border: none;
  border-radius: 0;
  background: transparent;
}
.orca-export-body pre code {
  border: none;
  border-radius: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  font-size: inherit;
}
.orca-export-body table { border-collapse: collapse; width: 100%; font-size: 13px; }
.orca-export-body :is(th, td) {
  border: 1px solid ${palette.border};
  padding: 6px 10px;
  text-align: left;
  vertical-align: top;
  overflow-wrap: break-word;
}
.orca-export-body th { background: ${palette.tableHeaderBg}; font-weight: 600; }
.orca-export-body :is(ul, ol) { padding-left: 1.65em; }
.orca-export-body ul { list-style-type: disc; }
.orca-export-body ol { list-style-type: decimal; }
.orca-export-body ul ul { list-style-type: circle; }
.orca-export-body li { margin: 0.25em 0; }
.orca-export-body li > p { margin-bottom: 0.35em; }
.orca-export-body li > p:last-child { margin-bottom: 0; }
.orca-export-body input[type="checkbox"] { margin-right: 0.45em; vertical-align: middle; }
.orca-export-body hr { border: 0; border-top: 1px solid ${palette.border}; margin: 1.25em 0; }
.orca-export-body [data-native-chat-gallery-item] {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.orca-export-body img { max-width: 100%; height: auto; border-radius: 6px; }
.orca-export-body svg.pele {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0.9em 0;
  border-radius: 8px;
  padding: 8px;
}
.orca-export-body [data-orca-export-hide],
.orca-export-body [data-native-chat-reply-actions] { display: none !important; }
@media print {
  table, img, svg { page-break-inside: avoid; }
  h1, h2, h3, h4, h5, h6 { page-break-after: avoid; }
}
`
}
