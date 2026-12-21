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

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('pages', mode)
    const request = operation(tx.objectStore('pages'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? Error('Unable to access recognized text.'))
  })
}

const range = (id: string) => IDBKeyRange.bound([id, 1], [id, Number.MAX_SAFE_INTEGER])

export async function recognizedPages(id: string) {
  const keys = await transaction('readonly', store => store.getAllKeys(range(id)))
  return new Set(keys.map(key => (key as [string, number])[1]))
}

export function getText(id: string, page: number): Promise<TextContent | undefined> {
  return transaction('readonly', store => store.get([id, page]))
}

export function rememberText(id: string, page: number, content: TextContent) {
  return transaction('readwrite', store => store.put(content, [id, page]))
}

export function forgetText(id: string) {
  return transaction('readwrite', store => store.delete(range(id)))
}
