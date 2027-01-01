import type { Recognition } from './recognition'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'

// Only read the page index at open. Recognized words and their positions are
// fetched on demand and share the same bounded memory cache as native text.
let database: Promise<IDBDatabase> | undefined
function open() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('markup-recognition', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pages')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => () => T) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('pages', mode)
    tx.oncomplete = () => resolve(result())
    tx.onabort = () => reject(tx.error ?? Error('Unable to access recognized text.'))
    let result: () => T
    try {
      result = operation(tx.objectStore('pages'))
    } catch (error) {
      tx.abort()
      reject(error)
    }
  })
}

// Keep the original [fingerprint, page] keys. A separate key range in the
// same transaction holds the small settings records. Previous caches lack
// these records and only contain OCR for originally textless pages.
const range = (id: string) => IDBKeyRange.bound([id, 1], [id, Number.MAX_SAFE_INTEGER])
const settings = (id: string) => IDBKeyRange.bound([id, 'source', 1], [id, 'source', Number.MAX_SAFE_INTEGER])

export function recognizedPages(id: string) {
  return transaction('readonly', store => {
    const keys = store.getAllKeys(range(id))
    const metadata = store.getAll(settings(id))
    return () => {
      const results = new Map<number, Recognition>()
      for (const key of keys.result) results.set((key as [string, number])[1], { active: true, replacesText: false })
      for (const { page, active, replacesText } of metadata.result) {
        if (results.has(page)) results.set(page, { active, replacesText })
      }
      return results
    }
  })
}

export function getText(id: string, page: number): Promise<TextContent | undefined> {
  return transaction('readonly', store => {
    const request = store.get([id, page])
    return () => request.result
  })
}

export function rememberText(id: string, page: number, content: TextContent, replacesText: boolean) {
  return transaction('readwrite', store => {
    store.put(content, [id, page])
    store.put({ page, active: true, replacesText }, [id, 'source', page])
    return () => undefined
  })
}

export function setTextSource(id: string, pages: number[], active: boolean) {
  return transaction('readwrite', store => {
    for (const page of pages) {
      const key = [id, 'source', page]
      const existing = store.get(key)
      existing.onsuccess = () => {
        store.put({ page, active, replacesText: existing.result?.replacesText ?? false }, key)
      }
    }
    return () => undefined
  })
}

export function forgetText(id: string) {
  return transaction('readwrite', store => {
    store.delete(range(id))
    store.delete(settings(id))
    return () => undefined
  })
}
