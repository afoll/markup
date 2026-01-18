import path from 'path'
import { app } from 'electron'

let db: any = null
let Database: any = null

// Input validation and sanitization utilities
function sanitizeString(input: string, maxLength: number = 1000, fieldName: string = 'input'): string {
  if (typeof input !== 'string') {
    throw new Error(`Invalid ${fieldName}: must be a string`)
  }

  if (input.length > maxLength) {
    throw new Error(`Invalid ${fieldName}: exceeds maximum length of ${maxLength} characters`)
  }

  // Remove null bytes that could cause issues
  const sanitized = input.replace(/\0/g, '')

  return sanitized.trim()
}

function validateFileUrl(fileUrl: string): string {
  const sanitized = sanitizeString(fileUrl, 2000, 'file URL')

  if (sanitized.length === 0) {
    throw new Error('File URL cannot be empty')
  }

  return sanitized
}

function validateFileName(fileName: string): string {
  const sanitized = sanitizeString(fileName, 500, 'file name')

  if (sanitized.length === 0) {
    throw new Error('File name cannot be empty')
  }

  // Check for path traversal in file name
  if (sanitized.includes('..') || sanitized.includes('/') || sanitized.includes('\\')) {
    throw new Error('File name contains invalid characters')
  }

  return sanitized
}

// Try to load better-sqlite3 (optional dependency)
try {
  Database = require('better-sqlite3')
} catch (error) {
  console.warn('better-sqlite3 not available - persistence features will be disabled until Phase 3')
}

export function initDatabase() {
  if (!Database) {
    console.log('Skipping database initialization (better-sqlite3 not installed)')
    return
  }

  const userDataPath = app.getPath('userData')
  const dbPath = path.join(userDataPath, 'markup.db')

  db = new Database(dbPath)

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_url TEXT UNIQUE NOT NULL,
      file_name TEXT NOT NULL,
      last_opened INTEGER NOT NULL,
      last_page INTEGER DEFAULT 1,
      last_zoom REAL DEFAULT 100.0
    );

    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY,
      file_id INTEGER NOT NULL,
      page_num INTEGER NOT NULL,
      text TEXT NOT NULL,
      color TEXT NOT NULL,
      rects TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_highlights_file_page
    ON highlights(file_id, page_num);

    CREATE TABLE IF NOT EXISTS bookmarks (
      id TEXT PRIMARY KEY,
      file_id INTEGER NOT NULL,
      page_num INTEGER NOT NULL,
      title TEXT NOT NULL,
      note TEXT,
      order_index INTEGER NOT NULL,
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_bookmarks_file
    ON bookmarks(file_id, order_index);

    CREATE TABLE IF NOT EXISTS preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)

  console.log('Database initialized at:', dbPath)
}

export function getDatabase(): any {
  if (!db) {
    throw new Error('Database not initialized')
  }
  return db
}

function getOrCreateFileId(fileUrl: string, fileName: string): number {
  if (!db) {
    throw new Error('Database not initialized')
  }

  // Validate and sanitize inputs
  const sanitizedFileUrl = validateFileUrl(fileUrl)
  const sanitizedFileName = validateFileName(fileName)

  // Try to get existing file
  const existingFile = db.prepare('SELECT id FROM files WHERE file_url = ?').get(sanitizedFileUrl)

  if (existingFile) {
    // Update last_opened timestamp
    db.prepare('UPDATE files SET last_opened = ? WHERE id = ?').run(Date.now(), existingFile.id)
    return existingFile.id
  }

  // Create new file record
  const result = db.prepare(`
    INSERT INTO files (file_url, file_name, last_opened)
    VALUES (?, ?, ?)
  `).run(sanitizedFileUrl, sanitizedFileName, Date.now())

  return result.lastInsertRowid as number
}

export function saveHighlightsToDb(fileUrl: string, highlights: any[]): boolean {
  if (!db) {
    console.warn('Database not initialized, cannot save highlights')
    return false
  }

  try {
    // Begin transaction for atomicity
    db.prepare('BEGIN TRANSACTION').run()

    // Get or create file record
    const fileName = path.basename(fileUrl)
    const fileId = getOrCreateFileId(fileUrl, fileName)

    // Delete existing highlights for this file
    db.prepare('DELETE FROM highlights WHERE file_id = ?').run(fileId)

    // Insert new highlights
    const insertStmt = db.prepare(`
      INSERT INTO highlights (id, file_id, page_num, text, color, rects, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)

    for (const highlight of highlights) {
      insertStmt.run(
        highlight.id,
        fileId,
        highlight.pageNum,
        highlight.text,
        highlight.color,
        JSON.stringify(highlight.rects),
        highlight.timestamp
      )
    }

    // Commit transaction
    db.prepare('COMMIT').run()

    return true
  } catch (error) {
    // Rollback on error
    try {
      db.prepare('ROLLBACK').run()
    } catch (rollbackError) {
      console.error('Error rolling back transaction:', rollbackError)
    }
    console.error('Error saving highlights to database:', error)
    return false
  }
}

export function loadHighlightsFromDb(fileUrl: string): any[] {
  if (!db) {
    console.warn('Database not initialized, cannot load highlights')
    return []
  }

  try {
    // Validate input
    const sanitizedFileUrl = validateFileUrl(fileUrl)

    // Get file record
    const file = db.prepare('SELECT id FROM files WHERE file_url = ?').get(sanitizedFileUrl)

    if (!file) {
      // File not found, no highlights to load
      return []
    }

    // Query highlights for this file
    const highlights = db.prepare(`
      SELECT id, page_num, text, color, rects, timestamp
      FROM highlights
      WHERE file_id = ?
      ORDER BY timestamp ASC
    `).all(file.id)

    // Parse rects JSON back to objects with error handling
    return highlights.map((highlight: any) => {
      let rects
      try {
        rects = JSON.parse(highlight.rects)

        // Validate that rects is an array
        if (!Array.isArray(rects)) {
          console.error('Invalid rects format for highlight:', highlight.id, '- expected array, got:', typeof rects)
          rects = []
        }
      } catch (error) {
        console.error('Failed to parse rects JSON for highlight:', highlight.id, error)
        rects = []
      }

      return {
        id: highlight.id,
        pageNum: highlight.page_num,
        text: highlight.text,
        color: highlight.color,
        rects: rects,
        timestamp: highlight.timestamp
      }
    })
  } catch (error) {
    console.error('Error loading highlights from database:', error)
    return []
  }
}

export function saveBookmarksToDb(fileUrl: string, bookmarks: any[]): boolean {
  if (!db) {
    console.warn('Database not initialized, cannot save bookmarks')
    return false
  }

  try {
    // Begin transaction for atomicity
    db.prepare('BEGIN TRANSACTION').run()

    // Get or create file record
    const fileName = path.basename(fileUrl)
    const fileId = getOrCreateFileId(fileUrl, fileName)

    // Delete existing bookmarks for this file
    db.prepare('DELETE FROM bookmarks WHERE file_id = ?').run(fileId)

    // Insert new bookmarks
    const insertStmt = db.prepare(`
      INSERT INTO bookmarks (id, file_id, page_num, title, note, order_index, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)

    for (const bookmark of bookmarks) {
      insertStmt.run(
        bookmark.id,
        fileId,
        bookmark.pageNum,
        bookmark.title,
        bookmark.note || null,
        bookmark.order,  // Map 'order' field to 'order_index' column
        bookmark.timestamp
      )
    }

    // Commit transaction
    db.prepare('COMMIT').run()

    return true
  } catch (error) {
    // Rollback on error
    try {
      db.prepare('ROLLBACK').run()
    } catch (rollbackError) {
      console.error('Error rolling back transaction:', rollbackError)
    }
    console.error('Error saving bookmarks to database:', error)
    return false
  }
}

export function loadBookmarksFromDb(fileUrl: string): any[] {
  if (!db) {
    console.warn('Database not initialized, cannot load bookmarks')
    return []
  }

  try {
    // Validate input
    const sanitizedFileUrl = validateFileUrl(fileUrl)

    // Get file record
    const file = db.prepare('SELECT id FROM files WHERE file_url = ?').get(sanitizedFileUrl)

    if (!file) {
      // File not found, no bookmarks to load
      return []
    }

    // Query bookmarks for this file, ordered by order_index
    const bookmarks = db.prepare(`
      SELECT id, page_num, title, note, order_index, timestamp
      FROM bookmarks
      WHERE file_id = ?
      ORDER BY order_index ASC
    `).all(file.id)

    // Map database columns to Bookmark interface
    return bookmarks.map((bookmark: any) => ({
      id: bookmark.id,
      pageNum: bookmark.page_num,
      title: bookmark.title,
      note: bookmark.note,
      order: bookmark.order_index,  // Map 'order_index' column to 'order' field
      timestamp: bookmark.timestamp
    }))
  } catch (error) {
    console.error('Error loading bookmarks from database:', error)
    return []
  }
}
