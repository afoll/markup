export const viewModes = {
  single: { columns: 1, continuous: false },
  continuous: { columns: 1, continuous: true },
  'two-page': { columns: 2, continuous: false },
  'two-page-continuous': { columns: 2, continuous: true },
} as const

export type ViewMode = keyof typeof viewModes

export function viewModeFor(columns: 1 | 2, continuous: boolean): ViewMode {
  if (columns === 2) return continuous ? 'two-page-continuous' : 'two-page'
  return continuous ? 'continuous' : 'single'
}
