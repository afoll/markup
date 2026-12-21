import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Library } from '../db/database'
import type { BookmarkRecord, HighlightRecord } from '../api'
import { MAX_PDF_BYTES, writeMarkdown, writeSearchablePdf } from './exportFile'

let mainWindow: BrowserWindow | null = null
let library: Library | undefined
let openListening = false
let closeListening = false
let closing = false
let quitting = false
// A contributor checkout should never open a reader's installed library by
// default. Smoke tests pass their own temporary profile on the command line.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const profile = path.join(app.getPath('appData'), 'Markup Development')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
}

const devServer = !app.isPackaged && process.env.VITE_DEV_SERVER_URL
const entry = devServer ? new URL(devServer) : pathToFileURL(path.join(app.getAppPath(), 'dist', 'index.html'))
if (devServer && (entry.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(entry.hostname)
  || entry.username || entry.password)) {
  throw new Error('The development server must be on localhost.')
}
const approvedPaths = new Set<string>()
let pendingPdf: { path: string; fingerprint: string } | undefined

function isPdf(filePath: string) {
  return typeof filePath === 'string' && path.isAbsolute(filePath) && path.extname(filePath).toLowerCase() === '.pdf'
}

function approve(filePath: string) {
  if (!isPdf(filePath)) throw new Error('Choose a PDF file on disk.')
  approvedPaths.add(filePath)
  return filePath
}

function checkPath(filePath: string) {
  if (!approvedPaths.has(filePath)) throw new Error('Open this PDF from the file picker first.')
  return filePath
}

function db() {
  if (!library) throw new Error('Markup could not open the local library.')
  return library
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}

async function readPdf(filePath: string) {
  const file = await open(checkPath(filePath), 'r')
  try {
    const stats = await file.stat()
    if (!stats.isFile()) throw new Error('Choose a regular PDF file.')
    if (stats.size > MAX_PDF_BYTES) throw new Error('The file exceeds the 500 MB size limit.')
    const data = await file.readFile()
    const fingerprint = createHash('sha256').update(data).digest('hex')
    pendingPdf = { path: filePath, fingerprint }
    return { data, fingerprint, fileName: path.basename(filePath) }
  } finally {
    await file.close()
  }
}

// The renderer requests annotations only after PDF.js has parsed the new
// file and the previous document's writes have finished. Deferring the
// association keeps a failed or cancelled reopen from redirecting autosaves.
function openedPath(filePath: string) {
  checkPath(filePath)
  if (pendingPdf?.path === filePath) {
    db().identify(filePath, pendingPdf.fingerprint)
    pendingPdf = undefined
  }
  return filePath
}

async function exportMarkdown(filePath: string, content: string) {
  const { dir, name } = path.parse(checkPath(filePath))
  if (typeof content !== 'string') throw new Error('Invalid annotations.')
  const output = await dialog.showSaveDialog(mainWindow!, {
    title: 'Export annotations',
    defaultPath: path.join(dir, name + ' annotations.md'),
    filters: [{ name: 'Markdown', extensions: ['md'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  })
  if (output.canceled || !output.filePath) return false
  await writeMarkdown(output.filePath, content)
  return true
}

async function exportSearchablePdf(filePath: string, data: Uint8Array) {
  const { dir, name } = path.parse(checkPath(filePath))
  const output = await dialog.showSaveDialog(mainWindow!, {
    title: 'Save searchable PDF',
    defaultPath: path.join(dir, name + ' - searchable.pdf'),
    filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  })
  if (output.canceled || !output.filePath) return false
  await writeSearchablePdf(filePath, output.filePath, data)
  return true
}

// Accept calls only from the app's own top-level frame. Navigation and popups
// are disabled, so a file dropped onto the window cannot replace the app.
function fromApp(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const frame = event.senderFrame
  return event.sender === mainWindow?.webContents && frame === event.sender.mainFrame && frame.url === entry.href
}

function handle<Args extends unknown[]>(channel: string, action: (...args: Args) => unknown) {
  ipcMain.handle(channel, (event, ...args: Args) => {
    if (!fromApp(event)) throw new Error('Invalid request origin.')
    return action(...args)
  })
}

async function result(action: () => object | void | Promise<object>, fallback = {}) {
  try {
    return { success: true, ...await action() }
  } catch (error) {
    return { success: false, error: errorMessage(error), ...fallback }
  }
}

function registerHandlers() {
  handle('open-file-dialog', async () => {
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })
    return canceled || !filePaths.length ? null : approve(filePaths[0])
  })
  handle('dropped-file', approve)
  handle('read-pdf-file', (filePath: string) => result(() => readPdf(filePath)))
  handle('export-markdown', exportMarkdown)
  handle('export-searchable-pdf', exportSearchablePdf)
  handle('save-highlights', (filePath: string, highlights: HighlightRecord[]) =>
    result(() => db().saveHighlights(checkPath(filePath), highlights)))
  handle('load-highlights', (filePath: string) =>
    result(() => ({ highlights: db().loadHighlights(openedPath(filePath)) }), { highlights: [] }))
  handle('save-bookmarks', (filePath: string, bookmarks: BookmarkRecord[]) =>
    result(() => db().saveBookmarks(checkPath(filePath), bookmarks)))
  handle('load-bookmarks', (filePath: string) =>
    result(() => ({ bookmarks: db().loadBookmarks(openedPath(filePath)) }), { bookmarks: [] }))
  handle('get-preferences', () => db().getPreferences())
  handle('save-preferences', (preferences: Record<string, unknown>) => db().savePreferences(preferences))
  handle('get-recent-files', () => {
    const recent = db().getRecentFiles().filter(file => isPdf(file.path))
    for (const file of recent) approve(file.path)
    return recent
  })
  handle('clear-recent-files', () => db().clearRecentFiles())
  handle('get-saved-position', (filePath: string) => db().getSavedPosition(openedPath(filePath)))
  handle('save-page', (filePath: string, page: number, fraction?: number) =>
    db().savePage(checkPath(filePath), page, fraction))

  ipcMain.on('open-listening', (event, listening) => {
    if (!fromApp(event)) return
    openListening = listening
    deliverOpenRequest()
  })
  ipcMain.on('close-listening', (event, listening) => {
    if (fromApp(event)) closeListening = listening
  })
  ipcMain.on('close-response', (event, accepted) => {
    if (!fromApp(event) || !closing) return
    closing = false
    if (!accepted) {
      quitting = false
      return
    }
    closeListening = false
    if (quitting) app.quit()
    else mainWindow?.close()
  })
}

// The OS can send a file before the window or the React listener exists.
// Markup has one document at a time, so keep the most recent request.
const argument = process.argv.slice(process.defaultApp ? 2 : 1)
  .find(arg => !arg.startsWith('-') && path.extname(arg).toLowerCase() === '.pdf')
let pendingFile = argument && path.resolve(argument)

function deliverOpenRequest() {
  if (mainWindow && pendingFile && openListening) {
    mainWindow.webContents.send('open-file', approve(pendingFile))
    pendingFile = undefined
  }
}

function activate(filePath?: string) {
  if (filePath && isPdf(filePath)) pendingFile = filePath
  if (!mainWindow) {
    if (app.isReady()) createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
  deliverOpenRequest()
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'Markup',
    backgroundColor: '#f9f9fa',
    icon: path.join(app.getAppPath(), 'public', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = win
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'" + (devServer ? " 'unsafe-inline'" : ''),
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "connect-src 'self'" + (devServer ? ' ws://localhost:* ws://127.0.0.1:*' : ''),
      "worker-src 'self' blob:",
      "font-src 'self' data: blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
    ].join('; ')
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } })
  })

  const resetListeners = () => {
    openListening = closeListening = closing = false
  }
  win.webContents.on('did-start-loading', resetListeners)
  win.webContents.on('render-process-gone', resetListeners)

  // Native window close and Cmd+Q must give autosave a chance to flush.
  win.on('close', event => {
    if (!closeListening) return
    event.preventDefault()
    if (closing) return
    closing = true
    win.webContents.send('close-requested')
  })
  win.on('closed', () => {
    resetListeners()
    approvedPaths.clear()
    pendingPdf = undefined
    mainWindow = null
  })

  void win.loadURL(entry.href)
}

if (!app.requestSingleInstanceLock({ filePath: pendingFile })) {
  app.quit()
} else {
  app.on('second-instance', (_event, _args, _cwd, data) => {
    const file = data && typeof data === 'object' && 'filePath' in data && data.filePath
    activate(typeof file === 'string' ? file : undefined)
  })
  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    activate(filePath)
  })
  app.on('activate', () => activate())
  app.on('before-quit', () => { quitting = true })
  app.on('will-quit', () => library?.close())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.whenReady().then(() => {
    try {
      library = new Library(path.join(app.getPath('userData'), 'markup.db'))
    } catch (error) {
      dialog.showErrorBox('Markup could not open the local library', errorMessage(error))
    }
    // Keep standard editing and app shortcuts on macOS. Chromium's default
    // view menu would otherwise zoom the entire UI instead of the PDF.
    Menu.setApplicationMenu(process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null)
    registerHandlers()
    if (!mainWindow) createWindow()
  })
}
