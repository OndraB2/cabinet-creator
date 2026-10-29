import { useUiStore } from './uiStore'
import { useProjectStore } from './projectStore'
import { copyInside } from '../model/place'
import { tr } from '../i18n'
import { carcassOf } from '../model/names'

/** Show an action's error, or select the panels it created. */
export function handleResult(r: string | { ids: string[] }) {
  const ui = useUiStore.getState()
  if (typeof r === 'string') ui.notify(r)
  else if (r.ids.length) ui.setSelection(r.ids)
  return typeof r !== 'string'
}

/** Select the whole cabinet a board belongs to (double click); a drawer or door part counts as its cabinet's. */
export function selectCabinet(panelId: string) {
  const project = useProjectStore.getState().project
  const panel = project.panels.find((p) => p.id === panelId)
  if (!panel) return
  const owner = panel.drawerId ? project.drawers.find((d) => d.id === panel.drawerId)?.left : panel.id
  if (owner) useUiStore.getState().setSelection(carcassOf(project, owner).map((p) => p.id))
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

/** Start or stop copying ('copy') or moving ('move') the selection with a base point (see DuplicateTool). */
function toggleBasePointTool(mode: 'copy' | 'move') {
  const ui = useUiStore.getState()
  if (ui.duplicating) {
    const same = ui.duplicating.mode === mode
    ui.setDuplicating(null)
    if (same) return
  }
  const project = useProjectStore.getState().project
  // drawer parts follow their cabinet, they are not picked on their own
  const ids = ui.selection.filter((id) => project.panels.some((p) => p.id === id && !p.drawerId))
  if (ids.length) ui.setDuplicating({ ids, base: null, mode })
  else ui.notify(mode === 'copy' ? tr().duplicate.selectFirst : tr().duplicate.selectToMove)
}

export const toggleDuplicate = () => toggleBasePointTool('copy')
export const toggleMove = () => toggleBasePointTool('move')

/** Start pasting copied parts: the user points into a cabinet and clicks. */
export function startPaste() {
  const ui = useUiStore.getState()
  if (ui.clipboard) ui.setPlacing('paste')
  else ui.notify(tr().actions.copyFirst)
}
