import { useUiStore } from './uiStore'
import { useProjectStore } from './projectStore'
import { copyInside } from '../model/place'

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
  ui.notify(`Zkopírováno ${items.length} ks – dej Vložit a klikni do jiné skříně.`, 'info')
}

/** Start pasting copied parts: the user points into a cabinet and clicks. */
export function startPaste() {
  const ui = useUiStore.getState()
  if (ui.clipboard) ui.setPlacing('paste')
  else ui.notify('Nejdřív vyber police nebo příčky a dej Kopírovat.')
}
