import { ChevronsDownUp, ChevronsUpDown, Search } from 'lucide-react'

export function TreeSearch({ name, query, setQuery }: {
  name: string, query: string, setQuery: (value: string) => void
}) {
  return (
    <label className="flex items-center mx-3 px-2 gap-2 h-8 shrink-0 rounded-lg mb-2 border border-edge bg-surface focus-within:ring-2 ring-blue-500">
      <Search size={14} className="text-gray-500 shrink-0" />
      <input type="search" placeholder={`Search ${name}`} aria-label={`Search ${name}`}
        value={query} className="min-w-0 flex-1 bg-transparent text-[13px] !outline-none" onChange={e => setQuery(e.target.value)} />
    </label>
  )
}

export function FoldAll({ folded, onChange }: { folded: boolean, onChange: (collapse: boolean) => void }) {
  const label = folded ? 'Expand all' : 'Collapse all'
  return (
    <button className="tool !w-7" title={label} aria-label={label} onClick={() => onChange(!folded)}>
      {folded ? <ChevronsUpDown /> : <ChevronsDownUp />}
    </button>
  )
}
