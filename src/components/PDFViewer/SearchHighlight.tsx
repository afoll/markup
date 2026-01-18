import { useEffect, useRef, useState } from 'react'
import { useSearchStore } from '../../stores/searchStore'
import { useDocumentStore } from '../../stores/documentStore'
import type { PDFRect } from '../../types'

interface SearchHighlightProps {
  pageNumber: number
  scale: number
}

function SearchHighlight({ pageNumber, scale }: SearchHighlightProps) {
  const { matches, currentMatchIndex } = useSearchStore()
  const { getPageDimensions } = useDocumentStore()
  const currentMatchRef = useRef<HTMLDivElement>(null)
  const [pageHeight, setPageHeight] = useState<number>(0)

  // Filter matches for this page
  const pageMatches = matches.filter(match => match.pageNum === pageNumber)

  // Load page dimensions to get the height for coordinate transformation
  useEffect(() => {
    getPageDimensions(pageNumber).then(dimensions => {
      setPageHeight(dimensions.height)
    }).catch(err => {
      console.error('Failed to get page dimensions:', err)
    })
  }, [pageNumber, getPageDimensions])

  // Auto-scroll to current match when it changes
  useEffect(() => {
    if (currentMatchRef.current) {
      currentMatchRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'center'
      })
    }
  }, [currentMatchIndex])

  if (pageMatches.length === 0 || pageHeight === 0) {
    return null
  }

  return (
    <div className="absolute inset-0 pointer-events-none">
      <svg className="w-full h-full">
        {pageMatches.map((match) => {
          const isCurrentMatch = match.matchIndex === currentMatchIndex

          return (
            <g key={match.matchIndex}>
              {match.rects.map((rect: PDFRect, rectIdx: number) => {
                // Convert PDF coordinates to viewport coordinates
                // PDF coordinates: origin at bottom-left, Y increases upward
                // SVG coordinates: origin at top-left, Y increases downward
                const x = rect.x * scale
                const y = (pageHeight - rect.y - rect.height) * scale
                const width = rect.width * scale
                const height = rect.height * scale

                return (
                  <rect
                    key={`${match.matchIndex}-${rectIdx}`}
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    fill={isCurrentMatch ? '#ff9500' : '#ffeb3b'}
                    fillOpacity={isCurrentMatch ? 0.5 : 0.3}
                    className={isCurrentMatch ? 'animate-pulse' : ''}
                  />
                )
              })}
            </g>
          )
        })}
      </svg>

      {/* Invisible scroll target for current match */}
      {pageMatches.map((match) => {
        const isCurrentMatch = match.matchIndex === currentMatchIndex
        if (!isCurrentMatch || match.rects.length === 0) return null

        const firstRect = match.rects[0]
        const x = firstRect.x * scale
        const y = (pageHeight - firstRect.y - firstRect.height) * scale

        return (
          <div
            key={`scroll-target-${match.matchIndex}`}
            ref={currentMatchRef}
            style={{
              position: 'absolute',
              left: `${x}px`,
              top: `${y}px`,
              width: '1px',
              height: '1px',
              pointerEvents: 'none'
            }}
          />
        )
      })}
    </div>
  )
}

export default SearchHighlight
