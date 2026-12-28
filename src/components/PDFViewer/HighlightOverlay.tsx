import { colors, useHighlightStore } from '../../stores/highlightStore'
import { highlightOpacity } from '../../lib/highlightColors'
import { useDocumentStore } from '../../stores/documentStore'
import { openMenu } from '../../stores/uiStore'

export default function HighlightOverlay({ pageNumber, scale }: { pageNumber: number, scale: number }) {
  const height = useDocumentStore(s => s.pageDimensions.get(pageNumber)?.height)
  const marks = useHighlightStore()
  const highlights = marks.getHighlightsForPage(pageNumber)
  if (!height || !highlights.length) return null

  return (
    <svg className="highlight-overlay absolute inset-0 w-full h-full pointer-events-none mix-blend-multiply">
      {highlights.map(h => (
        <g className="animate-fade-in" key={h.id}>
          {h.rects.map((rect, i) => (
            <rect key={i} x={rect.x * scale} y={(height - rect.y - rect.height) * scale}
              width={rect.width * scale} height={rect.height * scale}
              fill={colors[h.color]} fillOpacity={highlightOpacity} rx={1.5}
              stroke={marks.selectedHighlightId === h.id ? colors[h.color] : 'none'}
              className="highlight-rect pointer-events-auto cursor-pointer hover:opacity-70"
              onClick={event => openMenu('highlight', h.id, event)}
              onContextMenu={event => openMenu('highlight', h.id, event)}>
              <title>Change color, copy or delete</title>
            </rect>
          ))}
        </g>
      ))}
    </svg>
  )
}
