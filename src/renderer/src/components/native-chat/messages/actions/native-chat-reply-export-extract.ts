import { encodeBase64Bytes } from '@/lib/base64-bytes'
import { expandMarkdownImageCarouselsForExport } from '@/components/editor/document-images/markdown-image-carousel-export'
import { pinMermaidColors } from '../../../../../../shared/document-preview/mermaid-diagram'
import { withoutNativeChatVisualDirectiveLines } from '../../../../../../shared/native-chat/visuals/native-chat-visual-directive'
import {
  buildNativeChatReplyExportHtml,
  type NativeChatReplyExportFormat,
  type NativeChatReplyExportTheme
} from './native-chat-reply-export-html'

export type NativeChatReplyExportPayload = {
  title: string
  html: string
}

const UI_ONLY_SELECTORS = [
  '[data-native-chat-reply-actions]',
  '[data-orca-export-hide]',
  '.code-block-copy-btn',
  '[role="tooltip"]',
  '[hidden]'
]

const MAX_TITLE_LENGTH = 48

function stripMarkdownForTitle(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatFallbackTimestamp(timestamp: number | null | undefined): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
    return ''
  }
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
}

/** Derive a concise, filesystem-safe suggested filename stem from reply prose or timestamp. */
export function deriveNativeChatReplyExportTitle(
  markdown: string,
  timestamp?: number | null
): string {
  const cleaned = withoutNativeChatVisualDirectiveLines(markdown)
  let inFence = false
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence
      continue
    }
    if (inFence || !trimmed || /^[-*_]{3,}$/.test(trimmed)) {
      continue
    }
    const candidate = stripMarkdownForTitle(trimmed)
      .replace(/[/\\:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (candidate) {
      return candidate.length > MAX_TITLE_LENGTH
        ? candidate.slice(0, MAX_TITLE_LENGTH).trim()
        : candidate
    }
  }
  const stamp = formatFallbackTimestamp(timestamp)
  return stamp ? `orca-reply-${stamp}` : 'orca-reply'
}

export function detectCurrentColorScheme(): NativeChatReplyExportTheme {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark'
  }
  return 'light'
}

function scrubCodeBlockChrome(clone: Element): void {
  for (const codeBlock of clone.querySelectorAll('[data-native-chat-code-block]')) {
    for (const button of codeBlock.querySelectorAll('button')) {
      button.remove()
    }
    // Remove action containers left empty after removing wrap/copy buttons.
    for (const div of Array.from(codeBlock.querySelectorAll('div')).toReversed()) {
      if (div.children.length === 0 && (div.textContent ?? '').trim() === '') {
        div.remove()
      }
    }
  }
}

function unwrapImageButtons(clone: Element): void {
  for (const button of clone.querySelectorAll('button')) {
    const img = button.querySelector('img')
    if (img && button.querySelectorAll('img').length === 1) {
      button.replaceWith(img)
    }
  }
}

function collectKatexStyles(): string {
  if (typeof document === 'undefined') {
    return ''
  }
  const rules: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let cssRules: CSSRuleList
    try {
      cssRules = sheet.cssRules
    } catch {
      continue
    }
    const baseHref = sheet.href || document.baseURI
    for (const rule of Array.from(cssRules)) {
      const text = rule.cssText
      const isKatexRule =
        text.includes('.katex') ||
        (text.startsWith('@font-face') && /font-family:\s*["']?KaTeX_/i.test(text))
      if (!isKatexRule) {
        continue
      }
      rules.push(rewriteRelativeCssUrls(text, baseHref))
    }
  }
  return rules.join('\n')
}

function rewriteRelativeCssUrls(cssText: string, baseHref: string): string {
  if (!baseHref || !cssText.includes('url(')) {
    return cssText
  }
  return cssText.replace(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
    (match, quote: string, url: string) => {
      const trimmed = url.trim()
      if (!trimmed || /^(?:data:|https?:|file:|#)/i.test(trimmed)) {
        return match
      }
      try {
        const resolved = new URL(trimmed, baseHref).href
        return `url(${quote}${resolved}${quote})`
      } catch {
        return match
      }
    }
  )
}

async function readImageUrlAsDataUrl(src: string): Promise<string> {
  const response = await fetch(src)
  if (!response.ok) {
    throw new Error(`Unable to fetch image (${response.status})`)
  }
  const blob = await response.blob()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return `data:${blob.type || 'image/png'};base64,${encodeBase64Bytes(bytes)}`
}

function rasterizeLiveImageAsDataUrl(img: HTMLImageElement): string | null {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return null
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }
    ctx.drawImage(img, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

async function inlineLocalImageSources(liveRoot: Element, cloneRoot: Element): Promise<void> {
  const liveImages = Array.from(liveRoot.querySelectorAll<HTMLImageElement>('img'))
  const clonedImages = Array.from(cloneRoot.querySelectorAll<HTMLImageElement>('img'))
  const liveBySrc = new Map<string, HTMLImageElement>()
  for (const img of liveImages) {
    const src = img.getAttribute('src')
    if (src) {
      liveBySrc.set(src, img)
    }
  }

  await Promise.all(
    clonedImages.map(async (image) => {
      const src = image.getAttribute('src')
      if (!src || src.startsWith('data:') || src.startsWith('https:') || src.startsWith('http:')) {
        return
      }
      try {
        image.setAttribute('src', await readImageUrlAsDataUrl(src))
      } catch {
        const live = liveBySrc.get(src)
        const rasterized = live ? rasterizeLiveImageAsDataUrl(live) : null
        if (rasterized) {
          image.setAttribute('src', rasterized)
        }
      }
    })
  )
}

/** Clone a rendered assistant reply DOM subtree into a standalone HTML document for PDF or PNG export. */
export async function getNativeChatReplyExportPayload(options: {
  root: HTMLElement | null
  markdown: string
  format: NativeChatReplyExportFormat
  timestamp?: number | null
  timestampLabel?: string | null
  author?: string
  sourceTheme?: NativeChatReplyExportTheme
}): Promise<NativeChatReplyExportPayload | null> {
  const { root, markdown, format, timestamp, timestampLabel, author } = options
  if (!root) {
    return null
  }

  const clonedNode = root.cloneNode(true)
  if (!(clonedNode instanceof HTMLElement)) {
    return null
  }
  const clone = clonedNode

  // Pin Mermaid SVG variables from the live DOM before detaching from app stylesheets.
  const liveDiagrams = root.querySelectorAll<SVGSVGElement>('svg.pele')
  const clonedDiagrams = liveDiagrams.length
    ? clone.querySelectorAll<SVGSVGElement>('svg.pele')
    : []
  liveDiagrams.forEach((svg, index) => {
    const target = clonedDiagrams[index]
    if (!target) {
      return
    }
    const background = pinMermaidColors(svg, target)
    if (background) {
      target.style.backgroundColor = background
    }
  })

  await expandMarkdownImageCarouselsForExport(root, clone, readImageUrlAsDataUrl)

  for (const selector of UI_ONLY_SELECTORS) {
    for (const node of clone.querySelectorAll(selector)) {
      node.remove()
    }
  }
  scrubCodeBlockChrome(clone)
  unwrapImageButtons(clone)

  await inlineLocalImageSources(root, clone)

  const renderedHtml = clone.innerHTML.trim()
  if (!renderedHtml) {
    return null
  }

  const extraCss = clone.querySelector('.katex') ? collectKatexStyles() : undefined
  const title = deriveNativeChatReplyExportTitle(markdown, timestamp)
  const sourceTheme = options.sourceTheme ?? detectCurrentColorScheme()
  const html = buildNativeChatReplyExportHtml({
    title,
    renderedHtml,
    format,
    sourceTheme,
    meta:
      author || timestampLabel
        ? {
            ...(author ? { author } : {}),
            ...(timestampLabel ? { timestamp: timestampLabel } : {})
          }
        : undefined,
    extraCss
  })

  return { title, html }
}
