// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { buildNativeChatConversationExportPayload } from './native-chat-conversation-export-html'
import {
  buildExportableConversationTurns,
  findTurnKeyForMessage
} from './native-chat-conversation-export-turns'
import { createNativeChatConversationExportController } from './native-chat-conversation-export-context'
import { NativeChatConversationExportDialogHost } from './NativeChatConversationExportDialog'

const mockHtmlToPdf = vi.fn()
const mockHtmlToPng = vi.fn()

function msg(
  id: string,
  role: NativeChatMessage['role'],
  text: string,
  timestamp: number | null = 1_700_000_000_000
): NativeChatMessage {
  return {
    id,
    role,
    timestamp,
    source: 'transcript',
    blocks: [{ type: 'text', text }]
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockHtmlToPdf.mockResolvedValue({ success: true, filePath: '/tmp/conversation.pdf' })
  mockHtmlToPng.mockImplementation(async (args: { destination?: 'clipboard' | 'file' }) =>
    args.destination === 'file'
      ? { success: true, destination: 'file', filePath: '/tmp/conversation.png' }
      : { success: true, destination: 'clipboard' }
  )
  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: {
      export: {
        htmlToPdf: mockHtmlToPdf,
        htmlToPng: mockHtmlToPng
      }
    }
  })
})

afterEach(() => cleanup())

describe('buildExportableConversationTurns', () => {
  it('groups user prompts and assistant replies by turnKey and ignores reasoning/system rows', () => {
    const messages: NativeChatMessage[] = [
      msg('u1', 'user', 'First question', 1000),
      msg('r1', 'reasoning', 'Internal thought', 1001),
      msg('a1', 'assistant', 'First answer', 1002),
      msg('s1', 'system', 'System note', 1003),
      msg('u2', 'user', 'Second question', 2000),
      msg('a2', 'assistant', 'Part one', 2001),
      msg('a3', 'assistant', 'Part two', 2002)
    ]
    const turnKeys = ['t1', 't1', 't1', undefined, 't2', 't2', 't2']

    const turns = buildExportableConversationTurns(messages, turnKeys)
    expect(turns).toHaveLength(2)
    expect(turns[0]).toMatchObject({
      turnKey: 't1',
      index: 1,
      userText: 'First question',
      assistantTexts: ['First answer']
    })
    expect(turns[1]).toMatchObject({
      turnKey: 't2',
      index: 2,
      userText: 'Second question',
      assistantTexts: ['Part one', 'Part two']
    })
    expect(findTurnKeyForMessage(turns, 'a3')).toBe('t2')
    expect(findTurnKeyForMessage(turns, 'unknown')).toBe('t2')
  })
})

describe('buildNativeChatConversationExportPayload', () => {
  it('renders multiple turns with sanitized markdown and code block headers', () => {
    const turns = buildExportableConversationTurns(
      [
        msg('u1', 'user', 'Show a TypeScript snippet'),
        msg('a1', 'assistant', '```ts\nconst x = 1\n```\n<script>alert(1)</script>')
      ],
      ['t1', 't1']
    )

    const payload = buildNativeChatConversationExportPayload({
      turns,
      format: 'png',
      agentLabel: 'Claude',
      userLabel: 'You',
      summaryLabel: '1 turns',
      sourceTheme: 'dark'
    })

    expect(payload).not.toBeNull()
    expect(payload!.title).toBe('Show a TypeScript snippet')
    expect(payload!.html).toContain('Show a TypeScript snippet')
    expect(payload!.html).toContain('data-native-chat-code-block')
    expect(payload!.html).toContain('const x = 1')
    expect(payload!.html).not.toContain('<script>')
    expect(payload!.html).toContain('background: #171717')
  })
})

describe('NativeChatConversationExportDialogHost', () => {
  it('pre-selects the triggering turn, allows selecting multiple turns, and exports selected or entire conversation', async () => {
    const user = userEvent.setup()
    const controller = createNativeChatConversationExportController()

    const earlierMessages = [
      msg('u0', 'user', 'Earlier question', 500),
      msg('a0', 'assistant', 'Earlier answer', 600)
    ]
    const initialMessages = [
      msg('u1', 'user', 'First loaded question', 1000),
      msg('a1', 'assistant', 'First loaded answer', 1100),
      msg('u2', 'user', 'Second loaded question', 2000),
      msg('a2', 'assistant', 'Second loaded answer', 2100)
    ]

    function Harness() {
      const [loadedEarlier, setLoadedEarlier] = useState(false)
      const messages = loadedEarlier ? [...earlierMessages, ...initialMessages] : initialMessages
      const turnKeys = loadedEarlier
        ? ['t0', 't0', 't1', 't1', 't2', 't2']
        : ['t1', 't1', 't2', 't2']
      return (
        <NativeChatConversationExportDialogHost
          controller={controller}
          messages={messages}
          turnKeys={turnKeys}
          agentName="Claude"
          hasMore={!loadedEarlier}
          loadingEarlier={false}
          loadEarlier={async () => {
            setLoadedEarlier(true)
            return 'applied'
          }}
        />
      )
    }

    render(<Harness />)
    controller.open('a2')

    expect(await screen.findByText('Export conversation')).toBeTruthy()
    expect(screen.getByText('1 of 2 turns selected')).toBeTruthy()

    // Select the first loaded turn too, switch to PDF, and export selected (2 turns).
    await user.click(screen.getByText(/First loaded question/))
    expect(screen.getByText('2 of 2 turns selected')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Export as PDF' }))
    await user.click(screen.getByRole('button', { name: 'Export selected (2)' }))

    await waitFor(() => expect(mockHtmlToPdf).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPdf).toHaveBeenCalledWith({
      title: 'First loaded question',
      html: expect.stringContaining('Second loaded answer')
    })

    // Re-open and click "Export entire conversation" — should page in earlier history and export all 3 turns.
    controller.open('a1')
    expect(await screen.findByText('Export conversation')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Export entire conversation' }))
    await waitFor(() => expect(mockHtmlToPng).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPng).toHaveBeenCalledWith(
      expect.objectContaining({
        destination: 'clipboard',
        html: expect.stringContaining('Earlier question')
      })
    )
    expect(mockHtmlToPng).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('Earlier answer')
      })
    )
    expect(mockHtmlToPng).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('First loaded answer')
      })
    )
    expect(mockHtmlToPng).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('Second loaded answer')
      })
    )
  })
})
