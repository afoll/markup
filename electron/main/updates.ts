import type { UpdateResult } from '../api'

const latestRelease = 'https://api.github.com/repos/afoll/markup/releases/latest'

// Only compare stable versions. A prerelease suffix or an unfamiliar tag
// must never be mistaken for a published upgrade.
function versionParts(version: unknown) {
  if (typeof version !== 'string' || !/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return
  const parts = version.replace(/^v/, '').split('.').map(Number)
  return parts.every(Number.isSafeInteger) ? parts : undefined
}

export async function checkForUpdates(
  installed: string, request: (url: string, init: RequestInit) => Promise<Response>,
): Promise<UpdateResult> {
  try {
    const response = await request(latestRelease, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Markup-Desktop' },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 429 || (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')))) {
      return { status: 'limited' }
    }
    if (!response.ok) return { status: 'failed' }
    const release = await response.json()
    if (!release || typeof release !== 'object' || !('tag_name' in release) ||
      !('draft' in release) || release.draft !== false ||
      !('prerelease' in release) || release.prerelease !== false) return { status: 'failed' }

    const current = versionParts(installed)
    const published = versionParts(release.tag_name)
    if (!current || !published) return { status: 'failed' }
    const latest = published.join('.')
    for (let i = 0; i < published.length; i++) {
      if (published[i] !== current[i]) return { status: published[i] > current[i] ? 'available' : 'ahead', latest }
    }
    return { status: 'current', latest }
  } catch {
    return { status: 'failed' }
  }
}
