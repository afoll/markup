import Toolbar from './components/Toolbar/Toolbar'
import PDFViewer from './components/PDFViewer/PDFViewer'
import Sidebar from './components/Sidebar/Sidebar'
import SearchBar from './components/SearchBar/SearchBar'
import { useUIStore } from './stores/uiStore'
import { useSearchStore } from './stores/searchStore'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'

function App() {
  const { sidebarOpen } = useUIStore()
  const { isActive: searchActive } = useSearchStore()

  // Set up global keyboard shortcuts
  useKeyboardShortcuts()

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      <Toolbar />

      <div className="flex flex-1 overflow-hidden relative">
        {sidebarOpen && (
          <div className="animate-slide-in-right">
            <Sidebar />
          </div>
        )}
        <div className="flex-1 transition-all duration-300">
          <PDFViewer />
        </div>
      </div>

      {searchActive && (
        <div className="animate-fade-in">
          <SearchBar />
        </div>
      )}
    </div>
  )
}

export default App
