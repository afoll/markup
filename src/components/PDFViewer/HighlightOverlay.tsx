import { colors, useHighlightStore } from '../../stores/highlightStore'
import { highlightOpacity, lineColors, lineOffset, lineWeight } from '../../lib/highlightColors'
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
        <g key={h.id} data-mark-style={h.style} color={colors[h.color]}
          className="animate-fade-in pointer-events-auto cursor-pointer hover:opacity-70"
          onClick={event => openMenu('highlight', h.id, event)}
          onContextMenu={event => openMenu('highlight', h.id, event)}>
          <title>Change style or color, copy or delete</title>
          {h.rects.map((rect, i) => {
            const x = rect.x * scale
            const y = (height - rect.y - rect.height) * scale
            const w = rect.width * scale
            const boxHeight = rect.height * scale
            const selected = marks.selectedHighlightId === h.id
            if (h.style === 'highlight') return (
              <rect key={i} x={x} y={y} width={w} height={boxHeight} className="highlight-rect"
                fill={colors[h.color]} fillOpacity={highlightOpacity} rx={1.5} stroke={selected ? 'currentColor' : 'none'} />
            )
            const baseline = y + boxHeight * lineOffset[h.style]
            return (
              <g key={i}>
                {/* The entire marked passage is a click target, even at low zoom. */}
                <rect x={x} y={y} width={w} height={boxHeight} fill="currentColor" fillOpacity={selected ? 0.3 : 0} />
                <line x1={x} x2={x + w} y1={baseline} y2={baseline} className="mark-line"
                  stroke={lineColors[h.color]} strokeWidth={Math.max(1.25, boxHeight * lineWeight)} />
              </g>
            )
          })}
        </g>
      ))}
    </svg>
  )
}
