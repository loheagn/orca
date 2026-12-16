// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import {
  createNativeChatConversationExportController,
  NativeChatConversationExportContext
} from './native-chat-conversation-export-context'
import { NativeChatShareAction } from './NativeChatShareAction'

vi.mock('@/app-shell/platform/web-client-location', () => ({
  isWebClientLocation: vi.fn(() => false)
}))

const mockHtmlToPdf = vi.fn()
const mockHtmlToPng = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isWebClientLocation).mockReturnValue(false)
  mockHtmlToPdf.mockResolvedValue({ success: true, filePath: '/tmp/reply.pdf' })
  mockHtmlToPng.mockImplementation(async (args: { destination?: 'clipboard' | 'file' }) =>
    args.destination === 'file'
      ? { success: true, destination: 'file', filePath: '/tmp/reply.png' }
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

function createExportBody(): HTMLDivElement {
  const body = document.createElement('div')
  body.innerHTML = '<div class="native-chat-markdown"><p>Reply body</p></div>'
  return body
}

describe('NativeChatShareAction', () => {
  it('hides in web client mode', () => {
    vi.mocked(isWebClientLocation).mockReturnValue(true)
    const { container } = render(
      <TooltipProvider>
        <NativeChatShareAction
          getExportRoot={() => createExportBody()}
          markdown="Reply body"
          timestamp={1_700_000_000_000}
        />
      </TooltipProvider>
    )
    expect(container.firstChild).toBeNull()
  })

  it('copies PNG by default, and supports saving PNG or exporting PDF to file', async () => {
    const user = userEvent.setup()
    const body = createExportBody()
    const activeStates: boolean[] = []

    render(
      <TooltipProvider>
        <NativeChatShareAction
          getExportRoot={() => body}
          markdown="Reply body"
          timestamp={1_700_000_000_000}
          author="Claude"
          onActiveChange={(active) => activeStates.push(active)}
        />
      </TooltipProvider>
    )

    const shareButton = screen.getByRole('button', { name: 'Share' })
    await user.click(shareButton)

    const copyPngItem = await screen.findByRole('menuitem', { name: 'Copy as PNG' })
    expect(screen.getByRole('menuitem', { name: 'Save as PNG' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Export as PDF' })).toBeTruthy()
    expect(activeStates).toContain(true)

    await user.click(copyPngItem)
    await waitFor(() => expect(mockHtmlToPng).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPng).toHaveBeenLastCalledWith({
      title: 'Reply body',
      html: expect.stringContaining('Reply body'),
      width: 760,
      destination: 'clipboard'
    })

    await user.click(shareButton)
    const savePngItem = await screen.findByRole('menuitem', { name: 'Save as PNG' })
    await user.click(savePngItem)
    await waitFor(() => expect(mockHtmlToPng).toHaveBeenCalledTimes(2))
    expect(mockHtmlToPng).toHaveBeenLastCalledWith({
      title: 'Reply body',
      html: expect.stringContaining('Reply body'),
      width: 760,
      destination: 'file'
    })

    await user.click(shareButton)
    const pdfItem = await screen.findByRole('menuitem', { name: 'Export as PDF' })
    await user.click(pdfItem)
    await waitFor(() => expect(mockHtmlToPdf).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPdf).toHaveBeenCalledWith({
      title: 'Reply body',
      html: expect.stringContaining('Reply body')
    })
  })

  it('offers More turns when conversation export context is provided', async () => {
    const user = userEvent.setup()
    const controller = createNativeChatConversationExportController()
    const openSpy = vi.spyOn(controller, 'open')

    render(
      <TooltipProvider>
        <NativeChatConversationExportContext.Provider value={controller}>
          <NativeChatShareAction
            getExportRoot={() => createExportBody()}
            messageId="msg-42"
            markdown="Reply body"
            timestamp={1_700_000_000_000}
          />
        </NativeChatConversationExportContext.Provider>
      </TooltipProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Share' }))
    const moreItem = await screen.findByRole('menuitem', { name: 'More turns…' })
    await user.click(moreItem)
    expect(openSpy).toHaveBeenCalledWith('msg-42')
  })
})
