import { useLayoutEffect, useState } from 'react'
import { AlertCircle, FileDown, LoaderCircle, X } from 'lucide-react'
import Toolbar from './components/Toolbar/Toolbar'
import PDFViewer from './components/PDFViewer/PDFViewer'
import Sidebar from './components/Sidebar/Sidebar'
import SearchBar from './components/SearchBar/SearchBar'
import AnnotationMenu from './components/AnnotationMenu'
import Welcome from './components/Welcome'
import Dialogs from './components/Dialogs'
import { useUIStore, panelLayout, showError } from './stores/uiStore'
import { useSearchStore } from './stores/searchStore'
import { useDocumentStore } from './stores/documentStore'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import TabBar from './components/TabBar'
import { openDroppedFiles } from './lib/documentActions'
import { saveAnnotations } from './lib/persistence'
import { cancelRecognition, showRecognition, useRecognition } from './lib/recognition'

function RecognitionProgress() {
  const task = useRecognition(s => s.task)
  if (!task) return null
  return (
    <div className="fixed z-40 bottom-5 right-6 rounded-xl bg-white shadow-soft-lg border border-black/10 p-3 w-72">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span role="status">{task.label}</span>
        {!task.saving && <button onClick={cancelRecognition} className="text-blue-700 text-[13px]">Cancel</button>}
      </div>
      <progress aria-label={task.label} className="w-full h-1.5 mt-2 block accent-blue-600" value={task.progress} />
    </div>
  )
}

export default function App() {
  const ui = useUIStore()
  const { loading, saveError, error, menu, notice } = ui
  const panels = panelLayout(ui)
  const recognizing = useRecognition(s => !!s.task)
  const searchActive = useSearchStore(s => s.isActive)
  const pdf = useDocumentStore(s => s.pdfDocument)
  const fileName = useDocumentStore(s => s.fileName)
  const [dropping, setDropping] = useState(false)
  useKeyboardShortcuts()
  useLayoutEffect(() => {
    const resize = () => useUIStore.setState({ viewportWidth: window.innerWidth })
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  return (
    <div className="flex flex-col h-screen select-none" onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      setDropping(true)
    }} onDragLeave={event => { if (!event.relatedTarget) setDropping(false) }}
      onDrop={async event => {
        event.preventDefault()
        setDropping(false)
        await openDroppedFiles(Array.from(event.dataTransfer.files)).catch(showError)
      }}>
      <TabBar />
      <div id="reader-panel" role="tabpanel" aria-label={fileName || 'New tab'}
        className="relative flex flex-col flex-1 min-h-0" {...(loading ? { inert: '' } : {})}>
        {pdf ? (
          <>
            <Toolbar key={pdf.loadingTask.docId} />
            <main className="flex flex-1 overflow-hidden">
              {panels.navigation && <Sidebar side="navigation" maxWidth={panels.maxWidth} />}
              <div className="relative flex min-w-0 flex-1">
                <PDFViewer />
                {searchActive && <SearchBar onRecognize={showRecognition} recognizing={recognizing} />}
              </div>
              {panels.annotations && <Sidebar side="annotations" maxWidth={panels.maxWidth} />}
            </main>
            <RecognitionProgress />
            {menu && <AnnotationMenu />}
          </>
        ) : <Welcome />}
      </div>
      {notice && !saveError && !error && <div role="status"
        className="fixed z-40 bottom-6 left-1/2 -translate-x-1/2 rounded-lg bg-gray-800 text-white text-[13px] py-2 px-4 shadow-soft-lg animate-fade-in pointer-events-none">
        {notice}
      </div>}
      {(saveError || error) && (
        <div className="fixed z-50 bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 text-sm px-4 py-2 rounded-xl bg-white shadow-lg border border-black/10" role="alert">
          <AlertCircle className="text-red-600 shrink-0" size={18} />
          <span className="break-words min-w-0">{saveError ? `Changes not saved. ${saveError}` : error}</span>
          {saveError ? <button className="primary" onClick={saveAnnotations}>Retry</button> :
            <button className="tool" aria-label="Dismiss" onClick={() => useUIStore.setState({ error: null })}><X /></button>}
        </div>
      )}
      {(dropping || loading) && (
        <div className={`fixed inset-x-0 bottom-0 z-50 grid place-items-center bg-white/55 ${dropping ? 'top-0 pointer-events-none ring-4 ring-inset ring-blue-500' : 'top-[42px]'}`}>
          <div role="status" className="bg-white shadow-lg rounded-xl px-5 py-3 flex items-center gap-3 text-sm font-medium">
            {loading ? <><LoaderCircle size={20} className="animate-spin" />Opening PDF…</> :
              <><FileDown className="text-blue-600" />Drop to open PDFs</>}
          </div>
        </div>
      )}
      <Dialogs />
    </div>
  )
}
