import { app, dialog, ipcMain, Menu } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { Library } from '../db/database'
import type { AnnotationChanges, Annotations, Appearance, ReadingPosition } from '../api'
import { MAX_PDF_BYTES, writeMarkdown, writePdfCopy } from './exportFile'
import { activate, applyAppearance, configureWindows, fromApp, ReaderWindow, siblings, type ReaderTab } from './windows'
import { openLibrary, saveAnnotations } from './annotations'

let library: Library | undefined
let appearance: Appearance = { theme: 'light', darkPages: true }

function isAppearance(value: unknown): value is Appearance {
  return !!value && typeof value === 'object' && 'theme' in value && 'darkPages' in value &&
    (value.theme === 'light' || value.theme === 'dark' || value.theme === 'system') &&
    typeof value.darkPages === 'boolean'
}

// A contributor checkout should never open a reader's installed library by
// default. Smoke tests pass their own temporary profile on the command line.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const profile = path.join(app.getPath('appData'), 'Markup Development')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
}

function isPdf(file: unknown): file is string {
  return typeof file === 'string' && path.isAbsolute(file) && path.extname(file).toLowerCase() === '.pdf'
}

function db() {
  if (!library) throw new Error('Markup could not open the local library.')
  return library
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}

async function readPdf(tab: ReaderTab, filePath: string) {
  if (tab.file !== filePath || tab.fingerprint || !isPdf(filePath)) throw new Error('Choose a PDF file first.')
  const file = await open(filePath, 'r')
  try {
    const stats = await file.stat()
    if (!stats.isFile()) throw new Error('Choose a regular PDF file.')
    if (stats.size > MAX_PDF_BYTES) throw new Error('The file exceeds the 500 MB size limit.')
    const data = await file.readFile()
    const fingerprint = createHash('sha256').update(data).digest('hex')
    if (tab.duplicate && fingerprint !== tab.duplicate.fingerprint) {
      throw new Error('This PDF has changed on disk. Open the updated file with Open PDF instead.')
    }
    tab.pendingHash = fingerprint
    return { success: true, data, fingerprint, fileName: path.basename(filePath) }
  } finally {
    await file.close()
  }
}

async function exportMarkdown(tab: ReaderTab, filePath: string, content: string) {
  tab.documentHash(filePath)
  const { dir, name } = path.parse(filePath)
  if (typeof content !== 'string') throw new Error('Invalid annotations.')
  const output = await dialog.showSaveDialog(tab.owner.native, {
    title: 'Export annotations',
    defaultPath: path.join(dir, name + ' annotations.md'),
    filters: [{ name: 'Markdown', extensions: ['md'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  })
  if (output.canceled || !output.filePath) return false
  await writeMarkdown(output.filePath, content)
  return true
}

async function savePdfCopy(tab: ReaderTab, filePath: string, data: Uint8Array, kind: 'annotated' | 'searchable') {
  tab.documentHash(filePath)
  if (kind !== 'annotated' && kind !== 'searchable') throw new Error('Invalid PDF export type.')
  const { dir, name } = path.parse(filePath)
  const output = await dialog.showSaveDialog(tab.owner.native, {
    title: 'Save ' + kind + ' PDF',
    defaultPath: path.join(dir, name + ' - ' + kind + '.pdf'),
    filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory'],
  })
  if (output.canceled || !output.filePath) return false
  await writePdfCopy(filePath, output.filePath, data)
  return true
}

function handle<Args extends unknown[]>(channel: string, action: (tab: ReaderTab, ...args: Args) => unknown) {
  ipcMain.handle(channel, (event, ...args: Args) => {
    const tab = fromApp(event)
    if (!tab) throw new Error('Invalid request origin.')
    return action(tab, ...args)
  })
}

function publishAnnotations(tab: ReaderTab, annotations: Annotations) {
  for (const other of siblings(tab)) other.contents.send('annotations', other.file, annotations)
}

function registerHandlers() {
  handle('open-file-dialog', async tab => {
    const { filePaths, canceled } = await dialog.showOpenDialog(tab.owner.native, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })
    if (!canceled && !tab.contents.isDestroyed()) tab.owner.open(filePaths.filter(isPdf))
  })
  handle('dropped-files', (tab, paths: string[]) => {
    const files = paths.filter(isPdf)
    if (!files.length) throw new Error('Drop a PDF file from your computer.')
    tab.owner.open(files)
  })
  handle('open-recent', (tab, file: string) => {
    if (!isPdf(file) || !db().getRecentFiles().some(item => item.path === file)) {
      throw new Error('This PDF is no longer in the recent list. Use Open PDF to select it again.')
    }
    tab.owner.open([file])
  })
  handle('new-tab', tab => { tab.owner.add() })
  handle('new-window', () => { new ReaderWindow() })
  handle('select-tab', (tab, id: number) => tab.owner.select(id))
  handle('close-tab', (tab, id: number) => tab.owner.closeTab(id))
  handle('move-tab', tab => tab.owner.moveOut(tab))
  handle('duplicate-window', (tab, position: ReadingPosition, sideBySide: boolean) => {
    if (!tab.file || !tab.fingerprint) throw new Error('Open a PDF first.')
    new ReaderWindow().open([tab.file], {
      position, fingerprint: tab.fingerprint, tileWith: sideBySide ? tab.owner.native.id : undefined,
    })
  })
  handle('read-pdf-file', (tab, file: string) =>
    readPdf(tab, file).catch(error => ({ success: false, error: errorMessage(error) })))
  handle('cancel-open', tab => {
    if (tab.fingerprint) return
    tab.file = null
    tab.pendingHash = tab.duplicate = undefined
    tab.owner.publish()
  })
  handle('export-markdown', exportMarkdown)
  handle('save-pdf-copy', savePdfCopy)

  // A file becomes a library document only after PDF.js accepts it. From
  // here on, every write is bound to the bytes this particular tab opened.
  handle('open-library', (tab, file: string) => {
    if (tab.file !== file || !tab.pendingHash) throw new Error('Read this PDF first.')
    const result = openLibrary(db(), file, tab.pendingHash)
    result.position = tab.bind(tab.pendingHash) ?? result.position
    publishAnnotations(tab, result.annotations)
    return result
  })
  handle('save-annotations', (tab, file: string, changes: AnnotationChanges) => {
    const result = saveAnnotations(db(), tab.documentHash(file), changes)
    publishAnnotations(tab, result)
    return result
  })
  handle('get-preferences', () => db().getPreferences())
  handle('set-appearance', (_tab, value: Appearance) => {
    if (!isAppearance(value)) throw new Error('Invalid appearance settings.')
    const next = { theme: value.theme, darkPages: value.darkPages }
    db().savePreferences({ appearance: next })
    appearance = next
    applyAppearance(appearance)
  })
  handle('save-preferences', (_tab, preferences: Record<string, unknown>) => db().savePreferences(preferences))
  handle('get-recent-files', () => db().getRecentFiles().filter(file => isPdf(file.path)))
  handle('clear-recent-files', () => db().clearRecentFiles())
  handle('save-page', (tab, file: string, page: number, fraction?: number) => {
    const hash = tab.documentHash(file)
    if (tab.isPrimary()) db().savePageByHash(hash, page, fraction)
  })

  ipcMain.on('tabs-listening', event => fromApp(event)?.owner.publish())
  ipcMain.on('appearance-listening', event => fromApp(event)?.contents.send('appearance-changed', appearance))
  ipcMain.on('open-listening', (event, listening) => {
    const tab = fromApp(event)
    if (!tab) return
    tab.ready = listening
    tab.deliver()
  })
  ipcMain.on('close-listening', (event, listening) => {
    const tab = fromApp(event)
    if (tab) tab.canRespond = listening
  })
  ipcMain.on('close-response', (event, accepted) => fromApp(event)?.respond?.(accepted === true))
}

const initialFiles = process.argv.slice(process.defaultApp ? 2 : 1)
  .filter(arg => !arg.startsWith('-'))
  .map(arg => path.resolve(arg))
  .filter(isPdf)
let ready = false
function route(files: string[]) {
  if (ready) activate(files)
  else initialFiles.push(...files)
}

if (!app.requestSingleInstanceLock({ files: initialFiles })) {
  app.quit()
} else {
  app.on('second-instance', (_event, _args, _cwd, data) => {
    const files = data && typeof data === 'object' && 'files' in data && data.files
    route(Array.isArray(files) ? files.filter(isPdf) : [])
  })
  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    if (isPdf(filePath)) route([filePath])
  })
  app.on('activate', () => route([]))
  app.on('will-quit', () => library?.close())

  app.whenReady().then(() => {
    try {
      library = new Library(path.join(app.getPath('userData'), 'markup.db'))
      const saved = library.getPreferences().appearance
      if (isAppearance(saved)) appearance = saved
    } catch (error) {
      dialog.showErrorBox('Markup could not open the local library', errorMessage(error))
    }
    Menu.setApplicationMenu(process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null)
    applyAppearance(appearance)
    registerHandlers()
    configureWindows()
    ready = true
    activate(initialFiles)
  })
}
