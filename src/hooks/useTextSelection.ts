import { useEffect, useState, type RefObject } from 'react'
import { useHighlightStore } from '../stores/highlightStore'
import { editComment, useUIStore } from '../stores/uiStore'
import type { HighlightColor, PDFRect, TextMarkStyle } from '../types'

interface SelectionPart {
  pageNum: number
  text: string
  rects: PDFRect[]
}

interface SelectionData {
  parts: SelectionPart[]
  position: { x: number, y: number }
}

function readSelection(): SelectionData | null {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const selected = selection.getRangeAt(0)
  const parts: SelectionPart[] = []
  let position: SelectionData['position'] | undefined

  // Split a drag across page boundaries. Ask only for individual text-node
  // rectangles so fully selected wrapper spans don't paint duplicate boxes.
  for (const page of document.querySelectorAll<HTMLElement>('.pdf-page-container')) {
    const layer = page.querySelector('.textLayer')
    if (!layer || !selected.intersectsNode(layer)) continue
    const scale = Number(page.dataset.scale)
    const bounds = page.getBoundingClientRect()
    const rects: PDFRect[] = []
    const text: string[] = []
    const nodes = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
    const part = new Range()
    let node: Node | null
    while ((node = nodes.nextNode())) {
      if (!selected.intersectsNode(node)) continue
      part.selectNodeContents(node)
      if (selected.startContainer === node) part.setStart(node, selected.startOffset)
      if (selected.endContainer === node) part.setEnd(node, selected.endOffset)
      if (part.collapsed) continue
      text.push(part.toString())
      if (node.parentElement?.nextElementSibling?.tagName === 'BR') text.push('\n')
      for (const box of part.getClientRects()) {
        if (!box.width || !box.height) continue
        position ??= { x: box.left + box.width / 2, y: box.top }
        rects.push({
          x: (box.left - bounds.left) / scale,
          y: (bounds.bottom - box.bottom) / scale,
          width: box.width / scale,
          height: box.height / scale,
        })
      }
    }
    const value = text.join('').trim()
    if (rects.length && value) parts.push({ pageNum: Number(page.dataset.page), text: value, rects })
  }
  return parts.length && position ? { parts, position } : null
}

function applySelection({ parts }: SelectionData, style: TextMarkStyle, color = useHighlightStore.getState().currentColor) {
  const { addHighlight, setCurrentColor, currentColor } = useHighlightStore.getState()
  if (color !== currentColor) setCurrentColor(color)
  for (const part of parts) addHighlight({ ...part, color, style })
  window.getSelection()?.removeAllRanges()
}

export function markSelection(style: TextMarkStyle) {
  const data = readSelection()
  if (!data) return false
  applySelection(data, style)
  return true
}

export function toggleMark(style: TextMarkStyle) {
  const { tool } = useUIStore.getState()
  if (!markSelection(style)) useUIStore.setState({ tool: tool === style ? null : style })
}

export function startComment(selection = readSelection()) {
  if (!selection) {
    const { tool } = useUIStore.getState()
    useUIStore.setState({ tool: tool === 'comment' ? null : 'comment', menu: null })
    return
  }
  const { pageNum, rects } = selection.parts[0]
  const scale = Number(document.querySelector<HTMLElement>(`[data-page="${pageNum}"]`)?.dataset.scale) || 1
  const { x, y, height } = rects[0]
  // Put the marker beside the selected line so it leaves the words legible.
  editComment({ pageNum, x: Math.max(0, x - 16 / scale), y: y + height / 2, text: '' })
}

export function useTextSelection(containerRef: RefObject<HTMLDivElement>) {
  const [picker, setPicker] = useState<SelectionData | null>(null)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let dragging = false
    let timer: number | undefined
    const dismiss = () => setPicker(null)
    const start = (event: PointerEvent) => {
      window.clearTimeout(timer)
      dragging = event.button === 0 && event.target instanceof Element && !!event.target.closest('.textLayer')
      dismiss()
    }
    const finish = () => {
      if (!dragging) return
      dragging = false
      // Wait until Chromium has finalized the selection after pointerup.
      timer = window.setTimeout(() => {
        const data = readSelection()
        if (!data) return
        const { tool } = useUIStore.getState()
        if (tool && tool !== 'comment') applySelection(data, tool)
        else setPicker(data)
      }, 0)
    }
    const context = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.textLayer')) return
      const data = readSelection()
      if (!data) return
      event.preventDefault()
      setPicker({ ...data, position: { x: event.clientX, y: event.clientY } })
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    const selectionChanged = () => {
      if (!window.getSelection()?.rangeCount) dismiss()
    }

    container.addEventListener('pointerdown', start)
    window.addEventListener('pointerup', finish)
    container.addEventListener('contextmenu', context)
    container.addEventListener('scroll', dismiss)
    window.addEventListener('resize', dismiss)
    window.addEventListener('keydown', keydown)
    document.addEventListener('selectionchange', selectionChanged)
    return () => {
      window.clearTimeout(timer)
      container.removeEventListener('pointerdown', start)
      window.removeEventListener('pointerup', finish)
      container.removeEventListener('contextmenu', context)
      container.removeEventListener('scroll', dismiss)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('keydown', keydown)
      document.removeEventListener('selectionchange', selectionChanged)
    }
  }, [containerRef])

  return {
    picker,
    onComment: () => {
      if (picker) startComment(picker)
      setPicker(null)
    },
    onMark: (style: TextMarkStyle, color?: HighlightColor) => {
      if (picker) applySelection(picker, style, color)
      setPicker(null)
    },
    onClose: () => setPicker(null),
  }
}
