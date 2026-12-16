// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  deriveNativeChatReplyExportTitle,
  getNativeChatReplyExportPayload
} from './native-chat-reply-export-extract'

describe('deriveNativeChatReplyExportTitle', () => {
  it('derives a clean filename stem from the first prose line', () => {
    expect(deriveNativeChatReplyExportTitle('## 已完成修改：\n1. `foo.go` updated')).toBe(
      '已完成修改：'
    )
    expect(deriveNativeChatReplyExportTitle('```ts\nconst x = 1\n```\nSummary: a/b:c')).toBe(
      'Summary a b c'
    )
  })

  it('falls back to a timestamped orca-reply name when markdown is empty', () => {
    const stamp = new Date(2026, 11, 16, 9, 5).getTime()
    expect(deriveNativeChatReplyExportTitle('', stamp)).toBe('orca-reply-20261216-0905')
    expect(deriveNativeChatReplyExportTitle('', null)).toBe('orca-reply')
  })
})

describe('getNativeChatReplyExportPayload', () => {
  it('strips UI chrome and code-block buttons while keeping language labels and highlighted code', async () => {
    const root = document.createElement('div')
    root.innerHTML = `
      <div class="native-chat-markdown">
        <p>Completed changes:</p>
        <div data-native-chat-code-block="">
          <div>
            <span data-code-language="ts"><span>TypeScript</span></span>
            <div>
              <button type="button" aria-label="Wrap lines">Wrap</button>
              <button type="button" aria-label="Copy code">Copy</button>
            </div>
          </div>
          <pre data-native-chat-code-content=""><code><span style="color: #61afef;">const</span> x = 1</code></pre>
        </div>
        <div data-native-chat-reply-actions=""><button>Share</button></div>
      </div>
    `

    const payload = await getNativeChatReplyExportPayload({
      root,
      markdown: 'Completed changes:',
      format: 'png',
      sourceTheme: 'dark',
      author: 'Claude',
      timestampLabel: 'Dec 16, 10:30'
    })

    expect(payload).not.toBeNull()
    expect(payload!.title).toBe('Completed changes')
    expect(payload!.html).toContain('TypeScript')
    expect(payload!.html).toContain('#61afef')
    expect(payload!.html).toContain('Claude')
    expect(payload!.html).toContain('Dec 16, 10:30')
    const bodyHtml = payload!.html.split('<div class="orca-export-body">')[1] ?? ''
    expect(bodyHtml).not.toContain('Wrap lines')
    expect(bodyHtml).not.toContain('Copy code')
    expect(bodyHtml).not.toContain('data-native-chat-reply-actions')
    expect(bodyHtml).not.toContain('>Share<')
    // Dark PNG keeps the dark canvas background.
    expect(payload!.html).toContain('background: #171717')
  })

  it('uses light paper for PDF while keeping dark code surfaces when captured from dark mode', async () => {
    const root = document.createElement('div')
    root.innerHTML = `<div class="native-chat-markdown"><p>Hello <code>world</code></p></div>`

    const payload = await getNativeChatReplyExportPayload({
      root,
      markdown: 'Hello world',
      format: 'pdf',
      sourceTheme: 'dark'
    })

    expect(payload).not.toBeNull()
    expect(payload!.html).toContain('background: #ffffff')
    expect(payload!.html).toContain('background: #1e1e22')
  })

  it('unwraps image buttons and returns null for an empty container', async () => {
    const empty = document.createElement('div')
    expect(
      await getNativeChatReplyExportPayload({
        root: empty,
        markdown: '',
        format: 'png'
      })
    ).toBeNull()

    const root = document.createElement('div')
    root.innerHTML = `
      <div data-native-chat-gallery-item="">
        <button type="button"><img src="data:image/png;base64,AAAA" alt="shot" /></button>
      </div>
    `
    const payload = await getNativeChatReplyExportPayload({
      root,
      markdown: '',
      format: 'png',
      sourceTheme: 'light'
    })
    expect(payload).not.toBeNull()
    expect(payload!.html).toContain('<img src="data:image/png;base64,AAAA" alt="shot">')
    expect(payload!.html).not.toContain('<button')
  })
})
