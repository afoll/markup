// Keep the URL shown for confirmation identical to what the OS receives.
// Reject ambiguous separators and credentials before handing a PDF link off.
export function webLink(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048 ||
    !/^https?:\/\/[^/\\\s]/i.test(value) || /[\p{Cc}\\]/u.test(value)) return null
  try {
    const url = new URL(value)
    if (url.username || url.password || url.href.length > 2048) return null
    return url
  } catch {
    return null
  }
}
