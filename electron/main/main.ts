import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import path from 'path'
import { initDatabase } from '../db/database'

let mainWindow: BrowserWindow | null = null

const getIconPath = () => {
  // In development, icon is in public folder relative to project root
  // In production, icon should be in resources/public
  if (!app.isPackaged) {
    return path.join(process.cwd(), 'public', 'icon.png')
  }
  return path.join(process.resourcesPath, 'public', 'icon.png')
}

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#ffffff',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  // Set Content Security Policy
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; " +
          "script-src 'self' 'unsafe-eval'; " +  // PDF.js worker requires eval
          "style-src 'self' 'unsafe-inline'; " +  // Tailwind and inline styles
          "img-src 'self' data: blob:; " +  // PDF images and data URIs
          "connect-src 'self' http://localhost:* ws://localhost:*; " +  // Dev server
          "worker-src 'self' blob:; " +  // PDF.js web worker
          "font-src 'self' data:; " +
          "object-src 'none'; " +
          "base-uri 'self'; " +
          "form-action 'none';"
        ]
      }
    })
  })

  // In development, load from Vite dev server
  if (!app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    // In production, load the built files
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  // Initialize database
  initDatabase()

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// IPC Handlers
ipcMain.handle('open-file-dialog', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [
      { name: 'PDF Files', extensions: ['pdf'] }
    ]
  })

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }

  return result.filePaths[0]
})

// Read PDF file as buffer
ipcMain.handle('read-pdf-file', async (_event, filePath: string) => {
  try {
    // Validate file path input
    if (!filePath || typeof filePath !== 'string') {
      return { success: false, error: 'Invalid file path' }
    }

    // Only allow PDF files
    if (!filePath.toLowerCase().endsWith('.pdf')) {
      return { success: false, error: 'Only PDF files are allowed' }
    }

    // Prevent path traversal attacks
    const normalizedPath = path.normalize(filePath)
    const resolvedPath = path.resolve(normalizedPath)

    // Check for directory traversal attempts
    if (normalizedPath.includes('..') || resolvedPath !== path.resolve(filePath)) {
      console.error('Path traversal attempt detected:', filePath)
      return { success: false, error: 'Invalid file path' }
    }

    // Verify file exists and is a regular file (not directory or special file)
    const fs = await import('fs/promises')
    let stats
    try {
      stats = await fs.stat(resolvedPath)
    } catch (error) {
      console.error('File not found:', resolvedPath)
      return { success: false, error: 'File not found' }
    }

    if (!stats.isFile()) {
      console.error('Path is not a regular file:', resolvedPath)
      return { success: false, error: 'Path is not a file' }
    }

    // Additional security: check file size (prevent reading extremely large files)
    const MAX_FILE_SIZE = 500 * 1024 * 1024 // 500MB limit
    if (stats.size > MAX_FILE_SIZE) {
      console.error('File too large:', stats.size, 'bytes')
      return { success: false, error: 'File size exceeds maximum allowed (500MB)' }
    }

    // Now safe to read the file
    const buffer = await fs.readFile(resolvedPath)
    return {
      success: true,
      data: new Uint8Array(buffer),
      fileName: path.basename(resolvedPath)
    }
  } catch (error) {
    console.error('Error reading PDF file:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
})

// Highlight storage handlers
ipcMain.handle('save-highlights', async (_event, fileUrl: string, highlights: any[]) => {
  try {
    const { saveHighlightsToDb } = require('../db/database')
    const success = saveHighlightsToDb(fileUrl, highlights)
    return { success }
  } catch (error) {
    console.error('Error saving highlights:', error)
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
  }
})

ipcMain.handle('load-highlights', async (_event, fileUrl: string) => {
  try {
    const { loadHighlightsFromDb } = require('../db/database')
    const highlights = loadHighlightsFromDb(fileUrl)
    return { success: true, highlights }
  } catch (error) {
    console.error('Error loading highlights:', error)
    return { success: false, highlights: [], error: error instanceof Error ? error.message : 'Unknown error' }
  }
})

ipcMain.handle('save-bookmarks', async (_event, fileUrl: string, bookmarks: any[]) => {
  try {
    const { saveBookmarksToDb } = require('../db/database')
    const success = saveBookmarksToDb(fileUrl, bookmarks)
    return { success }
  } catch (error) {
    console.error('Error saving bookmarks:', error)
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
  }
})

ipcMain.handle('load-bookmarks', async (_event, fileUrl: string) => {
  try {
    const { loadBookmarksFromDb } = require('../db/database')
    const bookmarks = loadBookmarksFromDb(fileUrl)
    return { success: true, bookmarks }
  } catch (error) {
    console.error('Error loading bookmarks:', error)
    return { success: false, bookmarks: [], error: error instanceof Error ? error.message : 'Unknown error' }
  }
})

ipcMain.handle('get-preferences', async () => {
  // TODO: Implement in Phase 5
  return {}
})

ipcMain.handle('save-preferences', async (_event, preferences: any) => {
  // TODO: Implement in Phase 5
  console.log('Saving preferences:', preferences)
  return true
})
