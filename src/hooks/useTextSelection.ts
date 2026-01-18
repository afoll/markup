import { useEffect, RefObject } from 'react'
import type { PDFRect } from '../types'
import { useDocumentStore } from '../stores/documentStore'

export interface SelectionData {
  text: string
  rects: PDFRect[]
  pageNum: number
  clientRects: DOMRect[]
}

function convertClientRectsToPDFRects(
  clientRects: DOMRect[],
  pageContainer: HTMLElement | null,
  scale: number,
  pageNum: number
): PDFRect[] {
  if (!pageContainer) {
    console.warn('Page container not available for coordinate conversion')
    return []
  }

  const { getPageDimensions } = useDocumentStore.getState()

  // Get page dimensions (async, but should be cached)
  let pageHeight = 0
  getPageDimensions(pageNum).then(dims => {
    pageHeight = dims.height
  }).catch(err => {
    console.error('Error getting page dimensions:', err)
  })

  // If pageHeight not available yet, try synchronous access from cache
  const pageDims = useDocumentStore.getState().pageDimensions.get(pageNum)
  if (pageDims) {
    pageHeight = pageDims.height
  }

  if (pageHeight === 0) {
    console.warn('Page height not available for coordinate conversion')
    return []
  }

  const pageBounds = pageContainer.getBoundingClientRect()

  return clientRects.map(rect => {
    // Adjust for page position
    const relativeX = rect.left - pageBounds.left
    const relativeY = rect.top - pageBounds.top

    // Convert to PDF coordinates
    // PDF uses bottom-left origin, viewport uses top-left origin
    return {
      x: relativeX / scale,
      y: pageHeight - (relativeY / scale) - (rect.height / scale),
      width: rect.width / scale,
      height: rect.height / scale
    }
  })
}

export function useTextSelection(
  pageNumber: number,
  scale: number,
  containerRef: RefObject<HTMLDivElement>,
  onSelection: (selection: SelectionData) => void
) {
  useEffect(() => {
    const handleSelectionChange = () => {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed) return

      const selectedText = selection.toString().trim()
      if (!selectedText) return

      // Check if selection is within this page's text layer
      const container = containerRef.current
      if (!container) return

      const range = selection.getRangeAt(0)
      const commonAncestor = range.commonAncestorContainer

      // Check if the selection is within this page's container
      if (!container.contains(commonAncestor)) return

      const clientRects = Array.from(range.getClientRects())
      if (clientRects.length === 0) return

      // Convert to PDF coordinates
      const pdfRects = convertClientRectsToPDFRects(
        clientRects,
        container,
        scale,
        pageNumber
      )

      if (pdfRects.length === 0) return

      onSelection({
        text: selectedText,
        rects: pdfRects,
        pageNum: pageNumber,
        clientRects
      })
    }

    document.addEventListener('selectionchange', handleSelectionChange)
    return () => document.removeEventListener('selectionchange', handleSelectionChange)
  }, [pageNumber, scale, containerRef, onSelection])
}
