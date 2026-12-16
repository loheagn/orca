import { app, BrowserWindow } from 'electron'
import { writeFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { ExportTimeoutError } from './html-to-pdf'

const EXPORT_TIMEOUT_MS = 60_000
const DEFAULT_EXPORT_WIDTH = 760
const MIN_EXPORT_WIDTH = 360
const MAX_EXPORT_WIDTH = 1600
// Chromium/Skia cap bitmap surfaces around 16,384 px per side; stay safely below it.
const MAX_BITMAP_DIMENSION = 16_000

// Wait for images, fonts, and layout paint, then return the full content height to capture.
const WAIT_AND_MEASURE_SCRIPT = `
(async () => {
  const imgs = Array.from(document.images || [])
  await Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true })
            img.addEventListener('error', resolve, { once: true })
          })
    )
  )
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready
    } catch {
      // Ignore font loading errors so export still proceeds with fallback fonts.
    }
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const root = document.querySelector('.orca-export-root') || document.body
  const rect = root.getBoundingClientRect()
  const width = Math.max(Math.ceil(document.documentElement.clientWidth || rect.width), 1)
  const height = Math.max(
    Math.ceil(rect.bottom),
    Math.ceil(document.documentElement.scrollHeight),
    Math.ceil(document.body.scrollHeight),
    1
  )
  return { width, height }
})()
`

const WAIT_ONE_FRAME_SCRIPT = `
new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
`

export type HtmlToPngOptions = {
  width?: number
}

export function clampExportWidth(width?: number): number {
  if (typeof width !== 'number' || !Number.isFinite(width)) {
    return DEFAULT_EXPORT_WIDTH
  }
  return Math.max(MIN_EXPORT_WIDTH, Math.min(MAX_EXPORT_WIDTH, Math.round(width)))
}

export function computePngCaptureMetrics(measured: { width: number; height: number }): {
  width: number
  height: number
  scale: number
} {
  const width = Math.max(1, Math.min(MAX_BITMAP_DIMENSION, Math.ceil(measured.width)))
  const rawHeight = Math.max(1, Math.ceil(measured.height))
  const scale = rawHeight * 2 <= MAX_BITMAP_DIMENSION && width * 2 <= MAX_BITMAP_DIMENSION ? 2 : 1
  const height = Math.min(rawHeight, Math.floor(MAX_BITMAP_DIMENSION / scale))
  return { width, height, scale }
}

export async function htmlToPng(
  html: string,
  options?: HtmlToPngOptions,
  signal?: AbortSignal
): Promise<Buffer> {
  signal?.throwIfAborted()
  const width = clampExportWidth(options?.width)
  const tempDir = app.getPath('temp')
  const tempPath = path.join(tempDir, `orca-export-${randomUUID()}.html`)

  // Exclusive creation prevents writing through pre-seated symlinks; EEXIST paths belong to someone else.
  try {
    await writeFile(tempPath, html, {
      encoding: 'utf-8',
      flag: 'wx',
      ...(signal ? { signal } : {})
    })
  } catch (error) {
    if (isAlreadyExists(error)) {
      throw error
    }
    await removeOwnTempDocument(tempPath)
    throw error
  }

  try {
    signal?.throwIfAborted()
    const win = new BrowserWindow({
      show: false,
      width,
      height: 600,
      useContentSize: true,
      webPreferences: {
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        // Image/font readiness and layout measurement need JavaScript within the sandboxed renderer.
        javascript: true
      }
    })

    let timer: NodeJS.Timeout | undefined
    let removeAbortListener: (() => void) | undefined
    let removeLoadListeners: (() => void) | undefined

    try {
      const abortPromise = new Promise<never>((_resolve, reject) => {
        if (!signal) {
          return
        }
        const abort = (): void => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        removeAbortListener = () => signal.removeEventListener('abort', abort)
        if (signal.aborted) {
          abort()
        }
      })
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ExportTimeoutError()), EXPORT_TIMEOUT_MS)
      })

      const loadAndCapture = (async (): Promise<Buffer> => {
        signal?.throwIfAborted()
        const loadPromise = new Promise<void>((resolve, reject) => {
          const finish = (): void => resolve()
          const fail = (
            _event: Electron.Event,
            errorCode: number,
            errorDescription: string
          ): void => {
            reject(new Error(`Failed to load export document: ${errorDescription} (${errorCode})`))
          }
          win.webContents.once('did-finish-load', finish)
          win.webContents.once('did-fail-load', fail)
          removeLoadListeners = () => {
            win.webContents.removeListener('did-finish-load', finish)
            win.webContents.removeListener('did-fail-load', fail)
          }
        })

        await Promise.all([win.loadFile(tempPath), loadPromise])
        signal?.throwIfAborted()
        const measuredRaw: unknown = await win.webContents.mainFrame.executeJavaScript(
          WAIT_AND_MEASURE_SCRIPT,
          true
        )
        signal?.throwIfAborted()

        const metrics = computePngCaptureMetrics(parseMeasuredSize(measuredRaw, width))
        win.webContents.debugger.attach('1.3')
        try {
          await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
            width: metrics.width,
            height: metrics.height,
            deviceScaleFactor: metrics.scale,
            mobile: false
          })
          await win.webContents.mainFrame.executeJavaScript(WAIT_ONE_FRAME_SCRIPT, true)
          signal?.throwIfAborted()

          const result: unknown = await win.webContents.debugger.sendCommand(
            'Page.captureScreenshot',
            {
              format: 'png',
              fromSurface: true,
              captureBeyondViewport: true,
              clip: {
                x: 0,
                y: 0,
                width: metrics.width,
                height: metrics.height,
                scale: 1
              }
            }
          )

          const data = readScreenshotBase64(result)
          if (!data) {
            throw new Error('Failed to capture PNG screenshot')
          }
          return Buffer.from(data, 'base64')
        } finally {
          if (!win.isDestroyed() && win.webContents.debugger.isAttached()) {
            win.webContents.debugger.detach()
          }
        }
      })()

      return await Promise.race([loadAndCapture, timeoutPromise, abortPromise])
    } finally {
      removeAbortListener?.()
      removeLoadListeners?.()
      if (timer) {
        clearTimeout(timer)
      }
      if (!win.isDestroyed()) {
        win.destroy()
      }
    }
  } finally {
    await removeOwnTempDocument(tempPath)
  }
}

function parseMeasuredSize(
  value: unknown,
  fallbackWidth: number
): { width: number; height: number } {
  if (typeof value === 'object' && value !== null) {
    const width = 'width' in value && typeof value.width === 'number' ? value.width : fallbackWidth
    const height = 'height' in value && typeof value.height === 'number' ? value.height : 600
    return { width, height }
  }
  return { width: fallbackWidth, height: 600 }
}

function readScreenshotBase64(value: unknown): string | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof value.data === 'string'
  ) {
    return value.data
  }
  return null
}

function isAlreadyExists(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST'
}

// unlink removes the entry without following a symlink swapped in by another process.
async function removeOwnTempDocument(tempPath: string): Promise<void> {
  try {
    await unlink(tempPath)
  } catch {
    // Best-effort temp cleanup must not turn successful export into failure.
  }
}
