import type { HighlightColor } from '../types'

export const colors: Record<HighlightColor, string> = {
  yellow: '#ffda32', green: '#4bd187', blue: '#4ba6ff', pink: '#ff78ae', orange: '#ff993e',
}
export const highlightOpacity = 0.48

// Fine strokes need stronger ink on white paper. On darkened pages the
// overlay switches back to the bright swatch colors.
export const lineColors: Record<HighlightColor, string> = {
  yellow: '#b47a00', green: '#09834a', blue: '#1769cd', pink: '#d32a70', orange: '#d35709',
}

// Both the viewer and exported PDF measure from the top of each text box.
export const lineOffset = { underline: 0.91, strikethrough: 0.54 }
export const lineWeight = 0.075
