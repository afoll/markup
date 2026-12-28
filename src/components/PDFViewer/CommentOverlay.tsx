import { MessageSquareText } from 'lucide-react'
import { useCommentStore } from '../../stores/commentStore'
import { useDocumentStore } from '../../stores/documentStore'
import { editComment, openMenu, useUIStore } from '../../stores/uiStore'
import type { PageComment } from '../../types'

function pinPosition(point: Pick<PageComment, 'x' | 'y'>, scale: number) {
  return {
    left: `clamp(0px, ${point.x * scale - 12}px, 100% - 24px)`,
    bottom: `clamp(0px, ${point.y * scale - 12}px, 100% - 24px)`,
  }
}

export default function CommentOverlay({ pageNumber, scale }: { pageNumber: number, scale: number }) {
  const ready = useDocumentStore(s => s.pageDimensions.has(pageNumber))
  const comments = useCommentStore(s => s.comments)
  const selected = useCommentStore(s => s.selectedId)
  const placing = useUIStore(s => s.tool === 'comment')
  const editor = useUIStore(s => s.editor)
  const draft = editor && 'x' in editor && editor.pageNum === pageNumber ? editor : null
  if (!ready) return null

  return (
    <>
      {[...comments.values()].filter(c => c.pageNum === pageNumber).map(comment => (
        <button key={comment.id} className="comment-pin" style={pinPosition(comment, scale)}
          aria-label={`Comment on page ${pageNumber}, ${comment.text}`} title={comment.text}
          data-selected={selected === comment.id || undefined}
          data-editing-comment={draft?.id === comment.id || undefined}
          onClick={() => editComment(comment)} onContextMenu={e => openMenu('comment', comment.id, e)}>
          <MessageSquareText size={16} />
        </button>
      ))}
      {draft && !draft.id && <span className="comment-pin" style={pinPosition(draft, scale)} data-editing-comment>
        <MessageSquareText size={16} />
      </span>}
      {placing && <button aria-label={`Place comment on page ${pageNumber}`} className="absolute inset-0 z-20 cursor-crosshair"
        onClick={e => {
          const box = e.currentTarget.getBoundingClientRect()
          const x = e.detail ? e.clientX - box.left : box.width / 2
          const y = e.detail ? box.bottom - e.clientY : box.height / 2
          editComment({ pageNum: pageNumber, x: Math.max(0, x / scale), y: Math.max(0, y / scale), text: '' })
        }} />}
    </>
  )
}
