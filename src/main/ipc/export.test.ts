import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockShowSaveDialog,
  mockWriteFile,
  mockMkdir,
  mockHtmlToPdf,
  mockHtmlToPng,
  mockWriteClipboardPng,
  mockGetPath
} = vi.hoisted(() => ({
  mockShowSaveDialog: vi.fn(),
  mockWriteFile: vi.fn(),
  mockMkdir: vi.fn(),
  mockHtmlToPdf: vi.fn(),
  mockHtmlToPng: vi.fn(),
  mockWriteClipboardPng: vi.fn(),
  mockGetPath: vi.fn()
}))

vi.mock('node:fs/promises', () => ({
  mkdir: mockMkdir,
  writeFile: mockWriteFile
}))

vi.mock('electron', () => ({
  app: { getPath: mockGetPath },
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

vi.mock('../window/clipboard/clipboard-formats', () => ({
  writeClipboardPng: mockWriteClipboardPng
}))

import {
  DEFAULT_EXPORT_DIR_NAME,
  registerExportHandlers,
  resolveDefaultExportDirectory
} from './export'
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
    mockGetPath.mockImplementation((name: string) =>
      name === 'downloads' ? '/Users/tester/Downloads' : '/Users/tester'
    )
    mockMkdir.mockResolvedValue(undefined)
    mockWriteClipboardPng.mockResolvedValue(undefined)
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

  it('resolves the dedicated export directory under Downloads', () => {
    expect(resolveDefaultExportDirectory()).toBe(
      path.join('/Users/tester/Downloads', DEFAULT_EXPORT_DIR_NAME)
    )
  })

  it('rejects blank html with noContent errorCode', async () => {
    const handler = handlers.get('export:html-to-png')!
    const result = await handler(createFakeEvent(), { html: '   ', title: 'Reply' })
    expect(result).toMatchObject({ success: false, errorCode: 'noContent' })
    expect(mockHtmlToPng).not.toHaveBeenCalled()
    expect(mockWriteClipboardPng).not.toHaveBeenCalled()
  })

  it('copies PNG to clipboard by default without opening a save dialog', async () => {
    const pngBytes = Buffer.from([137, 80, 78, 71])
    mockHtmlToPng.mockResolvedValue(pngBytes)

    const handler = handlers.get('export:html-to-png')!
    const result = await handler(createFakeEvent(), {
      html: '<html><body>Hi</body></html>',
      title: 'reply',
      width: 760
    })

    expect(mockHtmlToPng).toHaveBeenCalledWith(
      '<html><body>Hi</body></html>',
      { width: 760 },
      expect.any(AbortSignal)
    )
    expect(mockWriteClipboardPng).toHaveBeenCalledWith(pngBytes)
    expect(mockShowSaveDialog).not.toHaveBeenCalled()
    expect(result).toEqual({ success: true, destination: 'clipboard' })
  })

  it('saves PNG to the dedicated export directory when destination is file', async () => {
    const pngBytes = Buffer.from([137, 80, 78, 71])
    const expectedDir = path.join('/Users/tester/Downloads', DEFAULT_EXPORT_DIR_NAME)
    const expectedFile = path.join(expectedDir, 'fix_ a_b_c.png')
    mockHtmlToPng.mockResolvedValue(pngBytes)
    mockShowSaveDialog.mockResolvedValue({ canceled: false, filePath: expectedFile })
    mockWriteFile.mockResolvedValue(undefined)

    const handler = handlers.get('export:html-to-png')!
    const result = await handler(createFakeEvent(), {
      html: '<html><body>Hi</body></html>',
      title: 'fix: a/b*c',
      width: 760,
      destination: 'file'
    })

    expect(mockMkdir).toHaveBeenCalledWith(expectedDir, { recursive: true })
    expect(mockShowSaveDialog).toHaveBeenCalledWith({
      defaultPath: expectedFile,
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    expect(mockWriteFile).toHaveBeenCalledWith(expectedFile, pngBytes)
    expect(mockWriteClipboardPng).not.toHaveBeenCalled()
    expect(result).toEqual({ success: true, destination: 'file', filePath: expectedFile })
  })

  it('saves PDF into the dedicated export directory and returns cancelled on dismiss', async () => {
    const expectedDir = path.join('/Users/tester/Downloads', DEFAULT_EXPORT_DIR_NAME)
    mockHtmlToPdf.mockResolvedValue(Buffer.from('%PDF'))
    mockShowSaveDialog.mockResolvedValue({ canceled: true, filePath: undefined })

    const handler = handlers.get('export:html-to-pdf')!
    const result = await handler(createFakeEvent(), {
      html: '<html><body>Hi</body></html>',
      title: 'summary'
    })

    expect(mockMkdir).toHaveBeenCalledWith(expectedDir, { recursive: true })
    expect(mockShowSaveDialog).toHaveBeenCalledWith({
      defaultPath: path.join(expectedDir, 'summary.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    expect(result).toEqual({ success: false, cancelled: true })
    expect(mockWriteFile).not.toHaveBeenCalled()
  })
})
