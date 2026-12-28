import { useEffect, useState } from 'react'
import { FileText, FolderOpen, Info, Keyboard, SunMoon } from 'lucide-react'
import { showError, useUIStore } from '../stores/uiStore'
import { chooseDocument } from '../lib/documentActions'
import { modifier } from '../hooks/useKeyboardShortcuts'

export default function Welcome() {
  const [files, setFiles] = useState<RecentFile[]>([])
  useEffect(() => {
    const refresh = () => { window.electronAPI?.getRecentFiles().then(setFiles).catch(showError) }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  return (
    <main className="flex flex-col h-full items-center justify-center bg-home gap-9">
      <div className="flex flex-col items-center">
        <img src="./icon.png" draggable={false} alt="" className="h-[104px] rounded-[24%] shadow-lg mb-5" />
        <h1 className="text-[32px] font-semibold tracking-tight">Markup</h1>
        <p className="text-[15px] text-gray-500 mt-1 mb-6">Drop a PDF here to start reading</p>
        <button aria-label="Open PDF" onClick={chooseDocument} className="primary flex items-center gap-2 !px-5 !py-2.5 shadow-sm">
          <FolderOpen size={17} /> Open PDF <span className="ml-4 text-xs opacity-85">{modifier} + O</span>
        </button>
      </div>
      {!!files.length && (
        <section className="w-[440px] max-h-[38vh] flex flex-col min-h-0">
          <div className="flex justify-between items-center mb-2 px-2">
            <h2 className="font-semibold text-sm">Recent documents</h2>
            <button className="text-xs text-action hover:underline" onClick={async () => {
              try {
                await window.electronAPI!.clearRecentFiles()
                setFiles([])
              } catch (error) { showError(error) }
            }}>Clear list</button>
          </div>
          <div className="overflow-y-auto">
            {files.map(file => (
              <button key={file.path} title={file.path} onClick={() => window.electronAPI!.openRecent(file.path).catch(showError)}
                className="flex items-center w-full text-left rounded-lg gap-3 p-2.5 hover:bg-hover text-sm">
                <FileText className="text-marker shrink-0" size={18} />
                <span className="truncate flex-1">{file.name}</span>
                <span className="text-xs text-gray-500">Page {file.page}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <button onClick={() => useUIStore.setState({ pdfDialog: 'appearance' })}
        className="absolute bottom-5 left-6 flex items-center gap-2 text-xs text-gray-500 hover:text-action">
        <SunMoon size={16} /> Appearance…
      </button>
      <button onClick={() => useUIStore.setState({ pdfDialog: 'about' })}
        className="absolute bottom-5 flex items-center gap-2 text-xs text-gray-500 hover:text-action">
        <Info size={16} /> About Markup
      </button>
      <button onClick={() => useUIStore.setState({ shortcuts: true })}
        className="absolute bottom-5 right-6 flex items-center gap-2 text-xs text-gray-500 hover:text-action">
        <Keyboard size={16} /> Keyboard shortcuts
      </button>
    </main>
  )
}
