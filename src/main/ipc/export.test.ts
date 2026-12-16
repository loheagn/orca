import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockShowSaveDialog, mockWriteFile, mockHtmlToPdf, mockHtmlToPng } = vi.hoisted(() => ({
  mockShowSaveDialog: vi.fn(),
  mockWriteFile: vi.fn(),
  mockHtmlToPdf: vi.fn(),
  mockHtmlToPng: vi.fn()
}))

vi.mock('node:fs/promises', () => ({
  writeFile: mockWriteFile
}))

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => undefined },
  dialog: { showSaveDialog: mockShowSaveDialog },
  ipcMain: {
    removeHandler: vi.fn(),
    handle: vi.fn()
  }
}))

vi.mock('../lib/html-to-pdf', () => ({
  ExportTimeoutError: class ExportTimeoutError extends Error {},
  htmlToPdf: mockHtmlToPdf
}))

vi.mock('../lib/html-to-png', () => ({
  htmlToPng: mockHtmlToPng
}))

import { registerExportHandlers } from './export'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

type RegisteredHandler = (event: unknown, args: unknown) => Promise<unknown>

function createFakeEvent() {
  return {
    sender: {
      isDestroyed: () => false,
      on: vi.fn(),
      off: vi.fn(),
      once: vi.fn(),
      removeListener: vi.fn()
    }
  }
}

describe('registerExportHandlers', () => {
  const handlers = new Map<string, RegisteredHandler>()

  beforeEach(() => {
    vi.clearAllMocks()
    handlers.clear()
    const registrar: IpcHandleRegistrar = {
      handle: (channel, listener) => {
        handlers.set(channel, (event, args) =>
          Promise.resolve(
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fake IPC event matches the handler's runtime shape.
            listener(event as Electron.IpcMainInvokeEvent, args)
          )
        )
      }
    }
    registerExportHandlers(registrar)
  })

  it('registers both html-to-pdf and html-to-png handlers', () => {
    expect(handlers.has('export:html-to-pdf')).toBe(true)
    expect(handlers.has('export:html-to-png')).toBe(true)
  })

  it('rejects blank html with noContent errorCode', async () => {
    const handler = handlers.get('export:html-to-png')!
    const result = await handler(createFakeEvent(), { html: '   ', title: 'Reply' })
    expect(result).toMatchObject({ success: false, errorCode: 'noContent' })
    expect(mockHtmlToPng).not.toHaveBeenCalled()
  })

  it('exports PNG with sanitized filename and PNG filter', async () => {
    const pngBytes = Buffer.from([137, 80, 78, 71])
    mockHtmlToPng.mockResolvedValue(pngBytes)
    mockShowSaveDialog.mockResolvedValue({ canceled: false, filePath: '/tmp/my_reply.png' })
    mockWriteFile.mockResolvedValue(undefined)

    const handler = handlers.get('export:html-to-png')!
    const result = await handler(createFakeEvent(), {
      html: '<html><body>Hi</body></html>',
      title: 'fix: a/b*c',
      width: 760
    })

    expect(mockHtmlToPng).toHaveBeenCalledWith(
      '<html><body>Hi</body></html>',
      { width: 760 },
      expect.any(AbortSignal)
    )
    expect(mockShowSaveDialog).toHaveBeenCalledWith({
      defaultPath: 'fix_ a_b_c.png',
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    expect(mockWriteFile).toHaveBeenCalledWith('/tmp/my_reply.png', pngBytes)
    expect(result).toEqual({ success: true, filePath: '/tmp/my_reply.png' })
  })

  it('returns cancelled when the user dismisses the save dialog', async () => {
    mockHtmlToPdf.mockResolvedValue(Buffer.from('%PDF'))
    mockShowSaveDialog.mockResolvedValue({ canceled: true, filePath: undefined })

    const handler = handlers.get('export:html-to-pdf')!
    const result = await handler(createFakeEvent(), {
      html: '<html><body>Hi</body></html>',
      title: 'summary'
    })

    expect(result).toEqual({ success: false, cancelled: true })
    expect(mockWriteFile).not.toHaveBeenCalled()
  })
})
