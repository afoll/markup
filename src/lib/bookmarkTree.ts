import type { Bookmark } from '../types'

// Records are saved in display order. Work in preorder so a whole branch
// moves as a unit, even when the UI is collapsed or filtered.
export function orderedBookmarks(items: Bookmark[]): Bookmark[] {
  const groups = new Map<string | undefined, Bookmark[]>()
  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    const siblings = groups.get(item.parentId) ?? []
    siblings.push(item)
    groups.set(item.parentId, siblings)
  }
  const result: Bookmark[] = []
  const stack = (groups.get(undefined) ?? []).reverse()
  while (stack.length) {
    const item = stack.pop()!
    result.push(item.order === result.length ? item : { ...item, order: result.length })
    const children = groups.get(item.id)
    if (children) for (let i = children.length - 1; i >= 0; --i) stack.push(children[i])
  }
  if (result.length !== items.length) throw new Error('Invalid bookmark hierarchy.')
  return result
}

export interface TreeItem {
  id: string
  parentId?: string
  title: string
  note?: string
  collapsed?: boolean
}

// Both PDF outlines and personal bookmarks arrive in preorder. Search
// through closed branches without changing their saved open/closed state.
export function visibleTree<T extends TreeItem>(items: T[], query = '') {
  const term = query.trim().toLowerCase()
  const matches = new Set<string>()
  if (term) {
    for (let i = items.length - 1; i >= 0; i--) {
      const { id, parentId, title, note } = items[i]
      if (matches.has(id) || title.toLowerCase().includes(term) || note?.toLowerCase().includes(term)) {
        matches.add(id)
        if (parentId) matches.add(parentId)
      }
    }
  }
  const depths = new Map<string, number>()
  const rows: { item: T, depth: number }[] = []
  for (const item of items) {
    if (term && !matches.has(item.id)) continue
    const depth = item.parentId ? depths.get(item.parentId) : 0
    if (depth === undefined) continue
    rows.push({ item, depth })
    if (term || !item.collapsed) depths.set(item.id, depth + 1)
  }
  return rows
}

function branchIds(items: Bookmark[], ids: string[]) {
  const moving = new Set(ids)
  for (const item of items) if (item.parentId && moving.has(item.parentId)) moving.add(item.id)
  return moving
}

export function headingChoices(items: Bookmark[], exclude: string[] = []) {
  const excluded = branchIds(items, exclude)
  const paths = new Map<string, string>()
  for (const item of items) {
    if (item.kind !== 'heading' || excluded.has(item.id)) continue
    const prefix = item.parentId ? paths.get(item.parentId) + ' › ' : ''
    paths.set(item.id, prefix + item.title)
  }
  return Array.from(paths, ([id, path]) => ({ id, path }))
}

export function moveBranches(items: Bookmark[], ids: string[], parentId?: string, beforeId?: string) {
  const byId = new Map(items.map(item => [item.id, item]))
  const moving = branchIds(items, ids)
  if (!ids.length || ids.some(id => !byId.has(id)) ||
      (parentId && (moving.has(parentId) || byId.get(parentId)?.kind !== 'heading')) ||
      (beforeId && (moving.has(beforeId) || !byId.has(beforeId) || byId.get(beforeId)?.parentId !== parentId))) return items
  const reveal = new Set<string>()
  for (let id = parentId; id; id = byId.get(id)?.parentId) reveal.add(id)
  const rest: Bookmark[] = []
  const branch: Bookmark[] = []
  for (const item of items) {
    if (moving.has(item.id)) {
      branch.push(item.parentId && moving.has(item.parentId) ? item : { ...item, parentId })
    } else {
      rest.push(item.collapsed && reveal.has(item.id) ? { ...item, collapsed: false } : item)
    }
  }
  const index = beforeId ? rest.findIndex(item => item.id === beforeId) : rest.length
  const combined = [...rest.slice(0, index), ...branch, ...rest.slice(index)]
  return orderedBookmarks(combined.map((item, order) => ({ ...item, order })))
}

export function removeEntry(items: Bookmark[], id: string) {
  const parentId = items.find(item => item.id === id)?.parentId
  return orderedBookmarks(items.filter(item => item.id !== id)
    .map(item => item.parentId === id ? { ...item, parentId } : item))
}
