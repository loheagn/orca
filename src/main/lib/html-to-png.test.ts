import { describe, expect, it, vi, beforeEach } from 'vitest'

const {
  mockDestroy,
  mockLoadFile,
  mockExecuteJavaScript,
  mockAttach,
  mockDetach,
  mockSendCommand,
  mockOnce,
  mockRemoveListener,
  mockWriteFile,
  mockUnlink
} = vi.hoisted(() => ({
  mockDestroy: vi.fn(),
  mockLoadFile: vi.fn(),
  mockExecuteJavaScript: vi.fn(),
  mockAttach: vi.fn(),
  mockDetach: vi.fn(),
  mockSendCommand: vi.fn(),
  mockOnce: vi.fn(),
  mockRemoveListener: vi.fn(),
  mockWriteFile: vi.fn(),
  mockUnlink: vi.fn()
}))

let attached = false
let destroyed = false

vi.mock('node:fs/promises', () => ({
  writeFile: mockWriteFile,
  unlink: mockUnlink
}))

vi.mock('electron', () => {
  class MockBrowserWindow {
    webContents = {
      once: mockOnce,
      removeListener: mockRemoveListener,
      mainFrame: {
        executeJavaScript: mockExecuteJavaScript
      },
      debugger: {
        attach: (...args: unknown[]) => {
          attached = true
          mockAttach(...args)
        },
        detach: () => {
          attached = false
          mockDetach()
        },
        isAttached: () => attached,
        sendCommand: mockSendCommand
      }
    }
    loadFile = mockLoadFile
    isDestroyed = () => destroyed
    destroy = () => {
      destroyed = true
      mockDestroy()
    }
  }
  return {
    app: { getPath: () => '/tmp' },
    BrowserWindow: MockBrowserWindow
  }
})

import { clampExportWidth, computePngCaptureMetrics, htmlToPng } from './html-to-png'

describe('html-to-png', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    attached = false
    destroyed = false
    mockWriteFile.mockResolvedValue(undefined)
    mockUnlink.mockResolvedValue(undefined)
    mockOnce.mockImplementation((event: string, listener: () => void) => {
      if (event === 'did-finish-load') {
        queueMicrotask(listener)
      }
    })
    mockLoadFile.mockResolvedValue(undefined)
  })

  it('clamps export widths into safe bounds', () => {
    expect(clampExportWidth(undefined)).toBe(760)
    expect(clampExportWidth(Number.NaN)).toBe(760)
    expect(clampExportWidth(120)).toBe(360)
    expect(clampExportWidth(900)).toBe(900)
    expect(clampExportWidth(4000)).toBe(1600)
  })

  it('uses 2x scale for normal replies and falls back to 1x for very tall replies', () => {
    expect(computePngCaptureMetrics({ width: 760, height: 1200 })).toEqual({
      width: 760,
      height: 1200,
      scale: 2
    })
    expect(computePngCaptureMetrics({ width: 760, height: 10_000 })).toEqual({
      width: 760,
      height: 10_000,
      scale: 1
    })
    expect(computePngCaptureMetrics({ width: 760, height: 25_000 })).toEqual({
      width: 760,
      height: 16_000,
      scale: 1
    })
  })

  it('captures full-height PNG via CDP, detaches debugger, and cleans up temp file', async () => {
    const expected = Buffer.from('fake-png-bytes')
    mockExecuteJavaScript
      .mockResolvedValueOnce({ width: 760, height: 920 })
      .mockResolvedValueOnce(undefined)
    mockSendCommand.mockImplementation(async (method: string) => {
      if (method === 'Page.captureScreenshot') {
        return { data: expected.toString('base64') }
      }
      return {}
    })

    const result = await htmlToPng('<html><body>Hello</body></html>', { width: 760 })

    expect(result.equals(expected)).toBe(true)
    expect(mockAttach).toHaveBeenCalledWith('1.3')
    expect(mockSendCommand).toHaveBeenCalledWith('Emulation.setDeviceMetricsOverride', {
      width: 760,
      height: 920,
      deviceScaleFactor: 2,
      mobile: false
    })
    expect(mockSendCommand).toHaveBeenCalledWith('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 760, height: 920, scale: 1 }
    })
    expect(mockDetach).toHaveBeenCalledTimes(1)
    expect(mockDestroy).toHaveBeenCalledTimes(1)
    expect(mockUnlink).toHaveBeenCalledTimes(1)
  })
})
