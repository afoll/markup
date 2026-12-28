import { app, BaseWindow, nativeTheme, screen, session, WebContentsView } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Appearance, ReadingPosition, WindowTabs } from '../api'

const devServer = !app.isPackaged && process.env.VITE_DEV_SERVER_URL
const entry = devServer ? new URL(devServer) : pathToFileURL(path.join(app.getAppPath(), 'dist', 'index.html'))
if (devServer && (entry.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(entry.hostname)
  || entry.username || entry.password)) {
  throw new Error('The development server must be on localhost.')
}

const windows = new Set<ReaderWindow>()
const readers = new Map<Electron.WebContents, ReaderTab>()
let quitting = false
let nextOpen = 0

function windowBackground() {
  return nativeTheme.shouldUseDarkColors ? '#191c22' : '#f7f8fa'
}

// The native theme updates the title bar, dialogs and Chromium's color
// scheme together. Hidden tabs and detached views share the same choice.
export function applyAppearance(appearance: Appearance) {
  nativeTheme.themeSource = appearance.theme
  for (const tab of readers.values()) tab.contents.send('appearance-changed', appearance)
}

interface Duplicate {
  position: ReadingPosition
  fingerprint: string
  tileWith?: number
}

// Each native view has its own selection, PDF.js worker, search and scroll
// state. Hiding or moving the view never tears down the document.
export class ReaderTab {
  readonly view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  readonly contents = this.view.webContents
  readonly id = this.contents.id
  owner: ReaderWindow
  file: string | null = null
  pendingHash?: string
  fingerprint?: string
  duplicate?: Duplicate
  private opened = 0
  ready = false
  canRespond = false
  respond?: (ok: boolean) => void
  private closing?: Promise<boolean>

  constructor(owner: ReaderWindow) {
    this.owner = owner
    this.view.setBackgroundColor(windowBackground())
    readers.set(this.contents, this)
    this.contents.on('will-navigate', e => e.preventDefault())
    this.contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.contents.on('did-start-loading', () => {
      this.ready = this.canRespond = false
      this.respond?.(false)
      this.fingerprint = this.pendingHash = undefined
    })
    this.contents.on('render-process-gone', () => {
      this.ready = this.canRespond = false
      this.respond?.(false)
      if (readers.has(this.contents)) this.contents.reload()
    })
    void this.contents.loadURL(entry.href)
  }

  get title() { return this.file ? path.basename(this.file) : 'New tab' }

  deliver() {
    if (this.ready && this.file && !this.fingerprint) this.contents.send('open-file', this.file)
  }

  documentHash(file: string) {
    if (this.file !== file || !this.fingerprint) throw new Error('This PDF is not open in the tab.')
    return this.fingerprint
  }

  bind(fingerprint: string) {
    this.fingerprint = fingerprint
    this.opened = ++nextOpen
    this.pendingHash = undefined
    const duplicate = this.duplicate
    this.duplicate = undefined
    if (duplicate?.tileWith) {
      const original = BaseWindow.fromId(duplicate.tileWith)
      if (original) this.owner.tileBeside(original)
    }
    return duplicate?.position
  }

  // The first view owns the resume point. Reading endnotes in another
  // window must not change where the original document opens tomorrow.
  isPrimary() {
    return !siblings(this).some(tab => tab.opened < this.opened)
  }

  requestClose() {
    if (!this.canRespond) return Promise.resolve(true)
    if (!this.closing) {
      this.closing = new Promise<boolean>(resolve => {
        this.respond = ok => {
          this.respond = undefined
          this.closing = undefined
          resolve(ok)
        }
        this.contents.send('close-requested')
      })
    }
    return this.closing
  }

  dispose() {
    readers.delete(this.contents)
    this.respond?.(true)
    if (!this.contents.isDestroyed()) this.contents.close()
  }
}

export function fromApp(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const tab = readers.get(event.sender)
  const frame = event.senderFrame
  if (tab && frame === event.sender.mainFrame && frame.url === entry.href) return tab
}

export function siblings(tab: ReaderTab) {
  return [...readers.values()].filter(t => t !== tab && t.fingerprint && t.fingerprint === tab.fingerprint)
}

function fileKey(file: string) {
  const normalized = path.normalize(file)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export class ReaderWindow {
  readonly native = new BaseWindow({
    width: 1200, height: 800, minWidth: 500, minHeight: 450,
    title: 'Markup', backgroundColor: windowBackground(),
    icon: path.join(app.getAppPath(), app.isPackaged ? 'dist' : 'public', 'icon.png'),
  })
  private tabs: ReaderTab[] = []
  private active!: ReaderTab
  private closing?: Promise<boolean>

  constructor(initial?: ReaderTab) {
    windows.add(this)
    this.native.on('focus', () => {
      // Keep the most recently focused window last for Explorer/OS opens.
      windows.delete(this)
      windows.add(this)
      this.active?.contents.focus()
    })
    this.native.on('resize', () => this.resize())
    this.native.on('close', event => {
      event.preventDefault()
      if (!quitting) void this.prepareClose().then(ok => {
        if (ok && windows.has(this)) this.native.destroy()
      })
    })
    this.native.on('closed', () => {
      windows.delete(this)
      // BaseWindow does not own its child webContents' lifetimes.
      for (const tab of this.tabs) tab.dispose()
      this.tabs = []
    })
    this.add(initial)
  }

  private resize() {
    const [width, height] = this.native.getContentSize()
    this.active.view.setBounds({ x: 0, y: 0, width, height })
  }

  add(tab = new ReaderTab(this)) {
    tab.owner = this
    this.native.contentView.addChildView(tab.view)
    this.tabs.push(tab)
    this.select(tab.id)
    return tab
  }

  private detach(tab: ReaderTab) {
    const index = this.tabs.indexOf(tab)
    if (index < 0 || this.tabs.length < 2) return false
    this.native.contentView.removeChildView(tab.view)
    this.tabs.splice(index, 1)
    if (this.active === tab) this.select(this.tabs[Math.min(index, this.tabs.length - 1)].id)
    else this.publish()
    return true
  }

  moveOut(tab: ReaderTab) {
    if (!this.closing && this.detach(tab)) new ReaderWindow(tab)
  }

  select(id: number) {
    const tab = this.tabs.find(t => t.id === id)
    if (!tab) return
    if (this.active !== tab) {
      this.active?.view.setVisible(false)
      this.active = tab
      this.resize()
      tab.view.setVisible(true)
    }
    tab.contents.focus()
    this.publish()
  }

  publish() {
    const state: WindowTabs = {
      activeId: this.active.id,
      tabs: this.tabs.map(tab => ({ id: tab.id, path: tab.file, title: tab.title })),
    }
    this.native.setTitle(this.active.file ? this.active.title + ' — Markup' : 'Markup')
    for (const tab of this.tabs) {
      if (tab.contents.getURL() === entry.href) tab.contents.send('tabs-changed', state)
    }
  }

  tileBeside(original: BaseWindow) {
    const { x, y, width, height } = screen.getDisplayMatching(original.getBounds()).workArea
    const half = Math.floor(width / 2)
    if (half < 500 || height < 450 || original.isFullScreen()) return
    if (original.isMaximized()) original.unmaximize()
    original.setBounds({ x, y, width: half, height })
    this.native.setBounds({ x: x + half, y, width: width - half, height })
  }

  open(files: string[], duplicate?: Duplicate) {
    for (const file of files) {
      const existing = this.tabs.find(t => t.file && fileKey(t.file) === fileKey(file))
      if (existing) {
        const previous = this.active
        this.select(existing.id)
        if (!previous.file && this.detach(previous)) previous.dispose()
        continue
      }
      const tab = this.active.file ? this.add() : this.active
      tab.file = file
      tab.duplicate = duplicate
      this.publish()
      tab.deliver()
    }
  }

  async closeTab(id: number) {
    const tab = this.tabs.find(t => t.id === id)
    if (!tab || this.closing) return
    if (this.tabs.length === 1 && !tab.file) return this.native.close()
    if (!(await tab.requestClose())) {
      if (windows.has(this)) this.select(id)
      return
    }
    if (this.closing || !this.tabs.includes(tab)) return
    if (this.tabs.length === 1) this.add()
    if (this.detach(tab)) tab.dispose()
  }

  prepareClose() {
    this.closing ??= this.confirmAll().finally(() => { this.closing = undefined })
    return this.closing
  }

  private async confirmAll() {
    for (const tab of this.tabs) {
      if (!(await tab.requestClose())) {
        this.select(tab.id)
        return false
      }
    }
    return true
  }
}

export function activate(files: string[]) {
  const win = [...windows].pop() ?? new ReaderWindow()
  if (win.native.isMinimized()) win.native.restore()
  win.native.focus()
  win.open(files)
}

export function configureWindows() {
  nativeTheme.on('updated', () => {
    const background = windowBackground()
    for (const win of windows) win.native.setBackgroundColor(background)
    for (const tab of readers.values()) tab.view.setBackgroundColor(background)
  })
  // This policy applies to every reader tab in the shared local session.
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
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } })
  })
  app.on('before-quit', event => {
    if (!windows.size) return
    event.preventDefault()
    if (quitting) return
    quitting = true
    void (async () => {
      for (const win of [...windows]) {
        if (!(await win.prepareClose())) {
          quitting = false
          return
        }
      }
      for (const win of [...windows]) win.native.destroy()
      app.quit()
    })()
  })
  app.on('window-all-closed', () => {
    if (!quitting && process.platform !== 'darwin') app.quit()
  })
}
