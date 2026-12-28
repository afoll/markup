const maxPixels = 12_000_000
const maxSide = 8192

// The browser has already snapped both edges to the display's pixel grid.
// Keep that exact size for the final canvas. On lower-density screens, use
// four samples per pixel when they fit in the existing page memory budget.
export function pageRaster(width: number, height: number, pixelRatio: number) {
  const limit = Math.min(Math.sqrt(maxPixels / (width * height)), maxSide / Math.max(width, height))
  if (limit < 1) {
    return {
      width: Math.max(1, Math.floor(width * limit)),
      height: Math.max(1, Math.floor(height * limit)),
      factor: 1,
    }
  }
  return { width, height, factor: pixelRatio < 2 && limit >= 2 ? 2 : 1 }
}
