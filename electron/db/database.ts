import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { AnnotationChanges, Annotations, Appearance, BookmarkRecord, BookmarkStyle, CommentRecord, HighlightRecord, RecentFile } from '../api'

function validateFraction(fraction: number) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw new Error('Invalid page position')
  return fraction
}

interface FileRecord {
  id: number
  content_hash: string | null
  annotation_revision: number
  last_page: number
  last_fraction: number
  last_opened: number
}

const colors = ['yellow', 'green', 'blue', 'pink', 'orange']
function validText(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('\0')
}

function validMark(mark: HighlightRecord | BookmarkRecord | CommentRecord) {
  return mark && validText(mark.id)
    && Number.isSafeInteger(mark.pageNum) && mark.pageNum >= 1
    && Number.isSafeInteger(mark.timestamp) && mark.timestamp >= 0 && mark.timestamp <= 8_640_000_000_000_000
}

function validateHighlight(mark: HighlightRecord) {
  if (!validMark(mark) || !validText(mark.text) || !colors.includes(mark.color)
      || !['highlight', 'underline', 'strikethrough'].includes(mark.style)
      || !Array.isArray(mark.rects) || mark.rects.length === 0
      || !Array.from(mark.rects).every(r => r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0)) {
    throw new Error('Invalid highlight data. The saved annotations have been left intact.')
  }
  return mark
}

function validateBookmark(mark: BookmarkRecord) {
  if (!validMark(mark) || !validText(mark.title) || !Number.isSafeInteger(mark.order) || mark.order < 0
      || (mark.kind !== undefined && mark.kind !== 'heading')
      || (mark.parentId !== undefined && !validText(mark.parentId))
      || (mark.collapsed !== undefined && (mark.kind !== 'heading' || typeof mark.collapsed !== 'boolean'))
      || (mark.note !== undefined && (typeof mark.note !== 'string' || mark.note.includes('\0')))
      || (mark.color !== undefined && (typeof mark.color !== 'string' || !/^#[\da-f]{6}$/i.test(mark.color)))
      || (mark.bold !== undefined && typeof mark.bold !== 'boolean')
      || (mark.italic !== undefined && typeof mark.italic !== 'boolean')) throw Error('Invalid bookmark data')
  if (mark.fraction !== undefined) validateFraction(mark.fraction)
  return mark
}

// Only an open ancestor can be a parent in the stored reading order. This
// also rules out missing parents, cycles and children of ordinary bookmarks.
function validateBookmarkTree(marks: BookmarkRecord[]) {
  const ancestors: string[] = []
  for (const mark of marks) {
    while (ancestors.length && ancestors[ancestors.length - 1] !== mark.parentId) ancestors.pop()
    if (mark.parentId !== undefined && !ancestors.length) throw Error('Invalid bookmark hierarchy')
    if (mark.kind === 'heading') ancestors.push(mark.id)
  }
}

function validateComment(mark: CommentRecord) {
  if (!validMark(mark) || !validText(mark.text) ||
      !Number.isFinite(mark.x) || mark.x < 0 || !Number.isFinite(mark.y) || mark.y < 0) {
    throw Error('Invalid page comment')
  }
  return mark
}

type Batch = Omit<AnnotationChanges, 'base'>

function validateBatch(batch: Batch) {
  function check<T extends { id: string }>(items: T[] | undefined, validate: (item: T) => T) {
    if (items === undefined) return
    if (!Array.isArray(items)) throw Error('Invalid annotation list')
    const ids = new Set<string>()
    for (const item of items) {
      validate(item)
      if (ids.has(item.id)) throw Error('Duplicate annotation ID')
      ids.add(item.id)
    }
  }
  check(batch.highlights, validateHighlight)
  check(batch.bookmarks, validateBookmark)
  if (batch.bookmarks?.some(mark => mark.parentId !== undefined)) {
    validateBookmarkTree([...batch.bookmarks].sort((a, b) => a.order - b.order))
  }
  check(batch.comments, validateComment)
}

export function readAppearance(value: unknown): Appearance | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('theme' in value)) return
  const { theme } = value
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
  if ('pageColor' in value) {
    const { pageColor } = value
    if (pageColor === 'auto' || pageColor === 'original' || pageColor === 'sepia') return { theme, pageColor }
  } else if ('darkPages' in value && typeof value.darkPages === 'boolean') {
    // Versions through 1.7.2 only offered a switch for dark mode.
    return { theme, pageColor: value.darkPages ? 'auto' : 'original' }
  }
}

// Appearance has its own handler, since it must also update the native theme.
function validPreference(key: string, value: unknown) {
  switch (key) {
    case 'sidebarOpen': case 'annotationsOpen': case 'toolbarVisible': return typeof value === 'boolean'
    case 'sidebarWidth': case 'annotationsWidth': return typeof value === 'number' && value >= 225 && value <= 440
    case 'sidebarTab': return value === 'thumbnails' || value === 'bookmarks' || value === 'outline'
    case 'annotationsTab': return value === 'highlights' || value === 'comments'
    case 'activePanel': return value === 'navigation' || value === 'annotations'
    case 'viewMode': return value === 'continuous' || value === 'single' || value === 'two-page' || value === 'two-page-continuous'
    case 'zoomMode': return value === 'custom' || value === 'fit-width' || value === 'fit-page' || value === 'fit-height'
    case 'zoom': return typeof value === 'number' && value >= 25 && value <= 500
    case 'color': return typeof value === 'string' && colors.includes(value)
    default: return false
  }
}

/** Use Electron's own SQLite runtime against the original Markup database. */
export class Library {
  private readonly db: DatabaseSync

  constructor(filePath: string) {
    this.db = new DatabaseSync(filePath, { enableForeignKeyConstraints: true })
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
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
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        page_num INTEGER NOT NULL,
        text TEXT NOT NULL,
        color TEXT NOT NULL,
        rects TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_highlights_file_page ON highlights(file_id, page_num);

      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        page_num INTEGER NOT NULL,
        title TEXT NOT NULL,
        note TEXT,
        order_index INTEGER NOT NULL,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bookmarks_file ON bookmarks(file_id, order_index);

      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        page_num INTEGER NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        text TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_comments_file_page ON comments(file_id, page_num);

      CREATE TABLE IF NOT EXISTS preferences (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
    // Migrate in place. A legacy row has no digest until the original path
    // is opened successfully for the first time in this version.
    this.transaction(() => {
      const columns = this.db.prepare('PRAGMA table_info(files)').all()
      if (!columns.some(c => c.name === 'content_hash')) {
        this.db.exec('ALTER TABLE files ADD COLUMN content_hash TEXT')
      }
      if (!columns.some(c => c.name === 'last_fraction')) {
        this.db.exec('ALTER TABLE files ADD COLUMN last_fraction REAL NOT NULL DEFAULT 0')
      }
      if (!columns.some(c => c.name === 'annotation_revision')) {
        this.db.exec('ALTER TABLE files ADD COLUMN annotation_revision INTEGER NOT NULL DEFAULT 0')
      }
      if (!this.db.prepare('PRAGMA table_info(highlights)').all().some(c => c.name === 'style')) {
        this.db.exec("ALTER TABLE highlights ADD COLUMN style TEXT NOT NULL DEFAULT 'highlight'")
      }
      const bookmarkColumns = new Set(this.db.prepare('PRAGMA table_info(bookmarks)').all().map(c => c.name))
      if (!bookmarkColumns.has('fraction')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN fraction REAL')
      if (!bookmarkColumns.has('color')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN color TEXT')
      if (!bookmarkColumns.has('bold')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN bold INTEGER')
      if (!bookmarkColumns.has('italic')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN italic INTEGER')
      if (!bookmarkColumns.has('kind')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN kind TEXT')
      if (!bookmarkColumns.has('parent_id')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN parent_id TEXT')
      if (!bookmarkColumns.has('collapsed')) this.db.exec('ALTER TABLE bookmarks ADD COLUMN collapsed INTEGER')
      this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_files_hash ON files(content_hash)')
    })
  }

  close() {
    this.db.close()
  }

  // A failed write must never leave the document with half its annotations.
  private transaction<T>(write: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private file(filePath: string) {
    // Prefer an exact legacy key. Explorer, the picker and a command line
    // can supply the same Windows path with different drive case or slashes.
    const exact = this.db.prepare('SELECT * FROM files WHERE file_url = ?').get(filePath)
    const row = exact ?? (process.platform === 'win32'
      ? this.db.prepare("SELECT * FROM files WHERE replace(file_url, '/', '\\') = ? COLLATE NOCASE")
        .get(path.normalize(filePath))
      : undefined)
    return row as unknown as FileRecord | undefined
  }

  // One row per distinct PDF. file_url is its most recent location. When
  // another PDF takes that path, keep the old row and all its annotations
  // under a non-filesystem key until those bytes are opened again.
  identify(filePath: string, fingerprint: string) {
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Invalid PDF fingerprint')
    this.transaction(() => {
      const atPath = this.file(filePath)
      if (atPath?.content_hash === fingerprint) return
      const known = this.db.prepare('SELECT * FROM files WHERE content_hash = ?')
        .get(fingerprint) as unknown as FileRecord | undefined

      if (atPath?.content_hash) {
        this.db.prepare('UPDATE files SET file_url = ?, last_opened = 0 WHERE id = ?')
          .run('sha256:' + atPath.content_hash, atPath.id)
      } else if (atPath && known) {
        // Two independently annotated legacy paths contain identical bytes.
        // Preserve both sets of marks and use the latest reading position.
        this.db.prepare('UPDATE highlights SET file_id = ? WHERE file_id = ?').run(known.id, atPath.id)
        this.db.prepare('UPDATE comments SET file_id = ? WHERE file_id = ?').run(known.id, atPath.id)
        this.db.prepare(`
          UPDATE bookmarks SET file_id = ?, order_index = order_index +
            (SELECT COALESCE(MAX(order_index) + 1, 0) FROM bookmarks WHERE file_id = ?)
          WHERE file_id = ?
        `).run(known.id, known.id, atPath.id)
        if (atPath.last_opened > known.last_opened) {
          this.db.prepare('UPDATE files SET last_page = ?, last_fraction = ?, last_opened = ? WHERE id = ?')
            .run(atPath.last_page, atPath.last_fraction, atPath.last_opened, known.id)
        }
        this.db.prepare('DELETE FROM files WHERE id = ?').run(atPath.id)
        this.bumpRevision(known.id)
      }

      const id = known?.id ?? (atPath && !atPath.content_hash ? atPath.id : this.createFile(filePath))
      this.db.prepare('UPDATE files SET file_url = ?, file_name = ?, content_hash = ? WHERE id = ?')
        .run(filePath, path.basename(filePath), fingerprint, id)
      // Invalid stored data must not commit a move or displace the open PDF.
      this.loadHighlights(filePath)
      this.loadBookmarks(filePath)
      this.readComments(id)
    })
  }

  private createFile(filePath: string) {
    return this.db.prepare(`
      INSERT INTO files (file_url, file_name, last_opened)
      VALUES (?, ?, 0)
    `).run(filePath, path.basename(filePath)).lastInsertRowid
  }

  private fileId(filePath: string) {
    return this.file(filePath)?.id ?? this.createFile(filePath)
  }

  // A second view may have opened a copy, moved the library record, or
  // replaced a PDF at the same path. Active views always write by digest.
  private identified(fingerprint: string) {
    const row = this.db.prepare('SELECT * FROM files WHERE content_hash = ?').get(fingerprint)
    if (!row) throw new Error('This PDF has not been opened in the library.')
    return row as unknown as FileRecord
  }

  getSavedPosition(filePath: string) {
    const file = this.file(filePath)
    return { page: file?.last_page ?? 1, fraction: file?.last_fraction ?? 0 }
  }

  savePage(filePath: string, page: number, fraction = 0) {
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page number')
    this.db.prepare('UPDATE files SET last_page = ?, last_fraction = ?, last_opened = ? WHERE id = ?')
      .run(page, validateFraction(fraction), Date.now(), this.fileId(filePath))
  }

  savePageByHash(fingerprint: string, page: number, fraction = 0) {
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page number')
    // A displaced record has no file on disk until its bytes are opened
    // again. Remember its position without adding it back to Recents.
    this.db.prepare(`
      UPDATE files SET last_page = ?, last_fraction = ?,
        last_opened = CASE WHEN file_url = 'sha256:' || content_hash THEN 0 ELSE ? END
      WHERE id = ?
    `).run(page, validateFraction(fraction), Date.now(), this.identified(fingerprint).id)
  }

  getRecentFiles(): RecentFile[] {
    return this.db.prepare(`
      SELECT file_url AS path, file_name AS name, last_page AS page FROM files
      WHERE last_opened > 0
      ORDER BY last_opened DESC, id DESC LIMIT 8
    `).all() as unknown as RecentFile[]
  }

  clearRecentFiles() {
    // Keep the files table's foreign keys and reading positions intact.
    this.db.exec('UPDATE files SET last_opened = 0 WHERE last_opened > 0')
  }

  private bumpRevision(id: number | bigint) {
    this.db.prepare('UPDATE files SET annotation_revision = annotation_revision + 1 WHERE id = ?').run(id)
  }

  readAnnotations(fingerprint: string): Annotations {
    return this.snapshot(this.identified(fingerprint))
  }

  private snapshot(file: FileRecord): Annotations {
    return {
      revision: file.annotation_revision,
      highlights: this.readHighlights(file.id),
      bookmarks: this.readBookmarks(file.id),
      comments: this.readComments(file.id),
    }
  }

  updateAnnotations(fingerprint: string, changes: AnnotationChanges,
    merge: (current: Annotations) => Batch) {
    return this.transaction(() => {
      const file = this.identified(fingerprint)
      const { base } = changes
      if (!base || !Number.isSafeInteger(base.revision) || base.revision < 0 || base.revision > file.annotation_revision
          || !Array.isArray(base.highlights) || !Array.isArray(base.bookmarks) || !Array.isArray(base.comments)) {
        throw Error('Invalid annotation snapshot')
      }
      if (base.revision === file.annotation_revision) this.writeAnnotations(file.id, changes)
      else {
        // A stale edit is merged by ID. Validate both inputs before merging
        // so invalid rows cannot be silently converted into deletions.
        validateBatch(base)
        validateBatch(changes)
        this.writeAnnotations(file.id, merge(this.snapshot(file)))
      }
      return this.readAnnotations(fingerprint)
    })
  }

  private writeAnnotations(id: number | bigint, batch: Batch) {
    validateBatch(batch)
    const { highlights, bookmarks, comments } = batch
    if (highlights) {
      this.db.prepare('DELETE FROM highlights WHERE file_id = ?').run(id)
      const insert = this.db.prepare(`
        INSERT INTO highlights (id, file_id, page_num, text, color, style, rects, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const mark of highlights) {
        insert.run(mark.id, id, mark.pageNum, mark.text, mark.color, mark.style, JSON.stringify(mark.rects), mark.timestamp)
      }
    }
    if (bookmarks) {
      this.db.prepare('DELETE FROM bookmarks WHERE file_id = ?').run(id)
      const insert = this.db.prepare(`
        INSERT INTO bookmarks (id, file_id, page_num, title, note, order_index, timestamp, fraction, color, bold, italic,
          kind, parent_id, collapsed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const mark of bookmarks) {
        const { color, bold, italic, kind, parentId, collapsed } = mark
        insert.run(mark.id, id, mark.pageNum, mark.title, mark.note ?? null, mark.order, mark.timestamp, mark.fraction ?? null,
          color ?? null, bold === undefined ? null : Number(bold), italic === undefined ? null : Number(italic),
          kind ?? null, parentId ?? null, collapsed === undefined ? null : Number(collapsed))
      }
    }
    if (comments) {
      this.db.prepare('DELETE FROM comments WHERE file_id = ?').run(id)
      const insert = this.db.prepare(`
        INSERT INTO comments (id, file_id, page_num, x, y, text, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      for (const mark of comments) {
        insert.run(mark.id, id, mark.pageNum, mark.x, mark.y, mark.text, mark.timestamp)
      }
    }
    this.bumpRevision(id)
  }

  saveHighlights(filePath: string, highlights: HighlightRecord[]) {
    this.transaction(() => this.writeAnnotations(this.fileId(filePath), { highlights }))
  }

  saveBookmarks(filePath: string, bookmarks: BookmarkRecord[]) {
    this.transaction(() => this.writeAnnotations(this.fileId(filePath), { bookmarks }))
  }

  loadHighlights(filePath: string): HighlightRecord[] {
    const file = this.file(filePath)
    return file ? this.readHighlights(file.id) : []
  }

  private readHighlights(fileId: number) {
    const rows = this.db.prepare(`
      SELECT id, page_num AS pageNum, text, color, style, rects, timestamp
      FROM highlights WHERE file_id = ? ORDER BY timestamp
    `).all(fileId) as unknown as Array<Omit<HighlightRecord, 'rects'> & { rects: string }>
    return rows.map(row => validateHighlight({ ...row, rects: JSON.parse(row.rects) }))
  }

  loadBookmarks(filePath: string): BookmarkRecord[] {
    const file = this.file(filePath)
    return file ? this.readBookmarks(file.id) : []
  }

  private readBookmarks(fileId: number) {
    const rows = this.db.prepare(`
      SELECT id, page_num AS pageNum, title, note, order_index AS "order", timestamp, fraction, color, bold, italic,
        kind, parent_id AS parentId, collapsed
      FROM bookmarks WHERE file_id = ? ORDER BY order_index, rowid
    `).all(fileId) as unknown as Array<Omit<BookmarkRecord, 'note' | 'fraction' | 'kind' | 'parentId' | 'collapsed' | keyof BookmarkStyle> & {
      note: string | null; fraction: number | null
      kind: 'heading' | null; parentId: string | null; collapsed: number | null
      color: string | null; bold: number | null; italic: number | null
    }>
    const marks = rows.map(({ note, fraction, color, bold, italic, kind, parentId, collapsed, ...row }) => validateBookmark({
      ...row,
      ...(kind === null ? {} : { kind }),
      ...(parentId === null ? {} : { parentId }),
      ...(collapsed === null ? {} : { collapsed: !!collapsed }),
      ...(color === null ? {} : { color }),
      ...(bold === null ? {} : { bold: !!bold }),
      ...(italic === null ? {} : { italic: !!italic }),
      ...(note === null ? {} : { note }),
      ...(fraction === null ? {} : { fraction }),
    }))
    validateBookmarkTree(marks)
    return marks
  }

  private readComments(fileId: number | bigint): CommentRecord[] {
    const rows = this.db.prepare(`
      SELECT id, page_num AS pageNum, x, y, text, timestamp
      FROM comments WHERE file_id = ? ORDER BY timestamp
    `).all(fileId) as unknown as CommentRecord[]
    return rows.map(row => validateComment({ ...row }))
  }

  getPreferences(): Record<string, unknown> {
    const rows = this.db.prepare('SELECT key, value FROM preferences').all() as { key: string; value: string }[]
    return Object.fromEntries(rows.map(({ key, value }) => [key, JSON.parse(value)]))
  }

  savePreferences(preferences: Record<string, unknown>) {
    if (!preferences || Object.getPrototypeOf(preferences) !== Object.prototype ||
        !Object.entries(preferences).every(([key, value]) => validPreference(key, value))) {
      throw Error('Invalid reading preferences')
    }
    this.writePreferences(preferences)
    return true
  }

  saveAppearance(value: Appearance) {
    const appearance = readAppearance(value)
    if (!appearance) throw Error('Invalid appearance settings.')
    this.writePreferences({ appearance })
    return appearance
  }

  private writePreferences(preferences: Record<string, unknown>) {
    this.transaction(() => {
      const upsert = this.db.prepare('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)')
      for (const [key, value] of Object.entries(preferences)) {
        upsert.run(key, JSON.stringify(value))
      }
    })
  }
}
