import { create } from 'zustand'
import type { WindowTabs } from '../../electron/api'
import { showError } from '../stores/uiStore'
import { useViewStore } from '../stores/viewStore'
import { savePosition } from './persistence'

// The window owns the tab order. Each renderer mirrors it so switching tabs
// never requires rebuilding a PDF or serializing its search and scroll state.
export const useTabs = create<WindowTabs>(() => ({ activeId: -1, tabs: [] }))

export function startTabs() {
  return window.electronAPI!.onTabsChanged(state => useTabs.setState(state))
}

export function newTab() {
  return window.electronAPI!.newTab().catch(showError)
}

export function newWindow() {
  return window.electronAPI!.newWindow().catch(showError)
}

async function openCopy(sideBySide: boolean) {
  const { position } = useViewStore.getState()
  await savePosition()
  await window.electronAPI!.duplicateWindow(position, sideBySide).catch(showError)
}

export const duplicateWindow = () => openCopy(false)
export const viewSideBySide = () => openCopy(true)

export function moveTabToWindow() {
  return window.electronAPI!.moveTabToWindow().catch(showError)
}

export function closeTab(id = useTabs.getState().activeId) {
  return window.electronAPI!.closeTab(id).catch(showError)
}

export function selectTab(id: number) {
  return window.electronAPI!.selectTab(id).catch(showError)
}

export function cycleTab(backwards: boolean) {
  const { tabs, activeId } = useTabs.getState()
  if (tabs.length < 2) return
  const current = tabs.findIndex(tab => tab.id === activeId)
  const next = (current + (backwards ? -1 : 1) + tabs.length) % tabs.length
  return selectTab(tabs[next].id)
}
