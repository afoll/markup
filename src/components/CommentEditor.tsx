import { useLayoutEffect, useRef, useState } from 'react'
import { MessageSquareText, Trash2, X } from 'lucide-react'
import { useCommentStore, type CommentDraft } from '../stores/commentStore'
import { useUIStore } from '../stores/uiStore'
import { modifier } from '../hooks/useKeyboardShortcuts'

function close() {
  useUIStore.setState({ editor: null })
}

export default function CommentEditor({ editor }: { editor: CommentDraft }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState(editor.text)
  const title = editor.id ? 'Edit comment' : 'Add a comment'
  useLayoutEffect(() => {
    const card = dialog.current!
    card.showModal()
    card.querySelector('textarea')?.focus()
    // The page is clipped and may be virtualized. Keep the editor in the
    // dialog layer even if its pin is offscreen or the window resizes.
    const position = () => {
      const pin = document.querySelector('[data-editing-comment]')?.getBoundingClientRect()
      const { width, height } = card.getBoundingClientRect()
      let left = (innerWidth - width) / 2
      let top = (innerHeight - height) / 2
      if (pin && pin.bottom > 0 && pin.top < innerHeight && pin.right > 0 && pin.left < innerWidth) {
        left = pin.right + width + 24 <= innerWidth ? pin.right + 12 : pin.left - width - 12
        top = pin.top - 12
        if (left < 12) {
          left = pin.left - width / 2
          top = pin.bottom + height + 24 <= innerHeight ? pin.bottom + 12 : pin.top - height - 12
        }
      }
      card.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px'
      card.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(card)
    const page = document.querySelector(`[data-page="${editor.pageNum}"]`)
    if (page) observer.observe(page)
    window.addEventListener('resize', position)
    return () => {
      window.removeEventListener('resize', position)
      observer.disconnect()
      card.close()
    }
  }, [editor])

  return (
    <dialog ref={dialog} onCancel={close} aria-label={title}
      className="fixed inset-auto m-0 w-80 rounded-xl border border-black/10 bg-white text-sm shadow-xl backdrop:bg-black/5">
      <form className="p-3" onSubmit={e => {
        e.preventDefault()
        if (!text.trim()) return
        useCommentStore.getState().saveComment({ ...editor, text })
        close()
      }}>
        <div className="flex items-center gap-2 mb-2">
          <MessageSquareText size={17} className="text-amber-700" />
          <h2 className="font-semibold">{title}</h2>
          <span className="text-xs text-gray-500">Page {editor.pageNum}</span>
          <button className="tool ml-auto" type="button" aria-label="Close comment" title="Cancel (Esc)" onClick={close}><X /></button>
        </div>
        <textarea className="field min-h-24 max-h-[45vh] resize-y" aria-label="Comment" placeholder="Write a comment…"
          rows={4} value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }} />
        <div className="flex items-center gap-3 mt-3">
          {editor.id && <button type="button" className="tool text-red-600" aria-label="Delete comment" title="Delete comment"
            onClick={() => { useCommentStore.getState().removeComment(editor.id!); close() }}><Trash2 /></button>}
          <button className="ml-auto text-gray-600 hover:text-black" type="button" onClick={close}>Cancel</button>
          <button className="primary" disabled={!text.trim()} title={`Save (${modifier}+Enter)`}>
            {editor.id ? 'Save changes' : 'Save comment'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
