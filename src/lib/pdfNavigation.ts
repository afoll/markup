import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useDocumentStore } from '../stores/documentStore'
import { notify, showError } from '../stores/uiStore'
import { useViewStore } from '../stores/viewStore'
import { pdfLinkTarget, resolvePdfDestination, type PdfLink } from './pdfDestinations'

let lastRequest = 0

export async function followPdfLink(pdf: PDFDocumentProxy, link: PdfLink): Promise<void> {
  if (useDocumentStore.getState().pdfDocument !== pdf) return
  const request = ++lastRequest
  const view = useViewStore.getState()
  const target = pdfLinkTarget(link)
  if (!target) return notify('This PDF link is unavailable.')
  if ('url' in target) {
    try {
      await window.electronAPI!.openExternalLink(target.url)
    } catch (error) {
      if (useDocumentStore.getState().pdfDocument === pdf) showError(error)
    }
    return
  }
  if ('action' in target) {
    const actions = {
      FirstPage: view.firstPage, LastPage: view.lastPage, NextPage: view.nextPage,
      PrevPage: view.previousPage, GoBack: view.goBack, GoForward: view.goForward,
    }
    return actions[target.action]()
  }

  // Do not interrupt a later jump if resolving a named destination takes time.
  const location = await resolvePdfDestination(pdf, target.dest).catch(() => null)
  if (request !== lastRequest || useDocumentStore.getState().pdfDocument !== pdf
      || view.navigation !== useViewStore.getState().navigation) return
  if (!location) return notify('Couldn’t find this location in the PDF.')
  if (location.rect) view.goToRect(location.page, location.rect)
  else view.goToPosition(location.page, location.fraction ?? 0)
}
