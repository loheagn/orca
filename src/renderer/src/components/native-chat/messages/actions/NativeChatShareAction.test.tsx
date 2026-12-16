// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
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
  mockHtmlToPng.mockResolvedValue({ success: true, filePath: '/tmp/reply.png' })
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

  it('opens the share menu and exports PDF or PNG via window.api.export', async () => {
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

    const pdfItem = await screen.findByRole('menuitem', { name: 'Export as PDF' })
    expect(screen.getByRole('menuitem', { name: 'Export as PNG' })).toBeTruthy()
    expect(activeStates).toContain(true)

    await user.click(pdfItem)
    await waitFor(() => expect(mockHtmlToPdf).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPdf).toHaveBeenCalledWith({
      title: 'Reply body',
      html: expect.stringContaining('Reply body')
    })

    await user.click(shareButton)
    const pngItem = await screen.findByRole('menuitem', { name: 'Export as PNG' })
    await user.click(pngItem)
    await waitFor(() => expect(mockHtmlToPng).toHaveBeenCalledTimes(1))
    expect(mockHtmlToPng).toHaveBeenCalledWith({
      title: 'Reply body',
      html: expect.stringContaining('Reply body'),
      width: 760
    })
  })
})
