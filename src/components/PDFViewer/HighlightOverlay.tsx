import { useHighlightStore } from '../../stores/highlightStore'
import { useDocumentStore } from '../../stores/documentStore'
import type { HighlightColor } from '../../types'

interface HighlightOverlayProps {
  pageNumber: number
  scale: number
}

const colorMap: Record<HighlightColor, string> = {
  yellow: '#ffeb3b',
  green: '#4caf50',
  blue: '#2196f3',
  pink: '#e91e63',
  orange: '#ff9800'
}

function HighlightOverlay({ pageNumber, scale }: HighlightOverlayProps) {
  const { getHighlightsForPage, setSelectedHighlight } = useHighlightStore()
  const { pageDimensions } = useDocumentStore()

  const pageHighlights = getHighlightsForPage(pageNumber)

  if (pageHighlights.length === 0) return null

  const pageDims = pageDimensions.get(pageNumber)
  if (!pageDims) return null

  const pageHeight = pageDims.height

  const handleHighlightClick = (highlightId: string) => {
    setSelectedHighlight(highlightId)
  }

  const handleRightClick = (e: React.MouseEvent, highlightId: string) => {
    e.preventDefault()
    setSelectedHighlight(highlightId)
    // Context menu will be shown in parent component
  }

  return (
    <div className="absolute inset-0 pointer-events-none">
      <svg className="w-full h-full">
        {pageHighlights.map((highlight) => (
          <g key={highlight.id}>
            {highlight.rects.map((rect, idx) => (
              <rect
                key={`${highlight.id}-${idx}`}
                x={rect.x * scale}
                y={(pageHeight - rect.y - rect.height) * scale}
                width={rect.width * scale}
                height={rect.height * scale}
                fill={colorMap[highlight.color]}
                fillOpacity={0.4}
                className="pointer-events-auto cursor-pointer hover:opacity-60 transition-opacity"
                style={{ mixBlendMode: 'multiply' }}
                onClick={() => handleHighlightClick(highlight.id)}
                onContextMenu={(e) => handleRightClick(e, highlight.id)}
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  )
}

export default HighlightOverlay
