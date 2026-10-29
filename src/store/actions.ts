import { useUiStore } from './uiStore'
import { useProjectStore } from './projectStore'
import { copyInside } from '../model/place'
import { tr } from '../i18n'

/** Show an action's error, or select the panels it created. */
export function handleResult(r: string | { ids: string[] }) {
  const ui = useUiStore.getState()
  if (typeof r === 'string') ui.notify(r)
  else if (r.ids.length) ui.setSelection(r.ids)
  return typeof r !== 'string'
}

/** Copy the selected shelves/partitions for pasting into another cabinet. */
export function copySelection() {
  const ui = useUiStore.getState()
  const items = copyInside(useProjectStore.getState().project, ui.selection)
  if (typeof items === 'string') {
    ui.notify(items)
    return
  }
  ui.setClipboard(items)
  ui.notify(tr().actions.copied(items.length), 'info')
}

/** Start or stop duplicating the selection with a base point (see DuplicateTool). */
export function toggleDuplicate() {
  const ui = useUiStore.getState()
  if (ui.duplicating) {
    ui.setDuplicating(null)
    return
  }
  const project = useProjectStore.getState().project
  const ids = ui.selection.filter((id) => project.panels.some((p) => p.id === id && !p.drawerId))
  if (ids.length) ui.setDuplicating({ ids, base: null })
  else ui.notify(tr().duplicate.selectFirst)
}

/** Start pasting copied parts: the user points into a cabinet and clicks. */
export function startPaste() {
  const ui = useUiStore.getState()
  if (ui.clipboard) ui.setPlacing('paste')
  else ui.notify(tr().actions.copyFirst)
}
