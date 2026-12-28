import { create } from 'zustand'
import type { PageComment } from '../types'

export type CommentDraft = Omit<PageComment, 'id' | 'timestamp'> & { id?: string }

export interface CommentStore {
  comments: Map<string, PageComment>
  selectedId: string | null
  isDirty: boolean
  saveComment: (draft: CommentDraft) => void
  removeComment: (id: string) => void
  replaceComments: (data: PageComment[]) => void
}

export const useCommentStore = create<CommentStore>((set, get) => ({
  comments: new Map(),
  selectedId: null,
  isDirty: false,
  saveComment: draft => {
    const text = draft.text.trim()
    if (!text) return
    const comments = new Map(get().comments)
    const id = draft.id ?? crypto.randomUUID()
    const previous = comments.get(id)
    if (previous?.text === text) return
    comments.set(id, { ...draft, id, text, timestamp: previous?.timestamp ?? Date.now() })
    set({ comments, isDirty: true })
  },
  removeComment: id => {
    const comments = new Map(get().comments)
    if (comments.delete(id)) set({ comments, isDirty: true })
  },
  replaceComments: data => set({ comments: new Map(data.map(mark => [mark.id, mark])), isDirty: false }),
}))
