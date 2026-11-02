import { AlignHorizontalSpaceAround, ClipboardCopy, ClipboardPaste, CopyPlus, Link2, Move, Trash2 } from 'lucide-react'
import type { Project } from '../model/types'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { copySelection, handleResult, startPaste, toggleDuplicate, toggleMove } from '../store/actions'
import { selectedUnit, wholeCabinet } from '../model/names'
import { groupParts } from '../model/groups'
import { useT } from '../i18n'
import { ic, tip } from './ui'

/** All panels connected to the selection through joints. */
function connectedTo(project: Project, ids: string[]): string[] {
  const seen = new Set(ids)
  const stack = [...ids]
  while (stack.length) {
    const id = stack.pop()!
    for (const j of project.joints) {
      for (const [a, b] of [
        [j.over, j.butt],
        [j.butt, j.over],
      ]) {
        if (a === id && !seen.has(b)) {
          seen.add(b)
          stack.push(b)
        }
      }
    }
  }
  return [...seen]
}

/** What is selected, in a few words: a cabinet, a drawer stack, a board or a count. */
function selectionLabel(project: Project, selection: string[], boards: (n: number) => string) {
  const carcass = wholeCabinet(project, selection)
  if (carcass) return groupParts(project).cabinets.find((c) => c.panels.includes(carcass[0]))?.label ?? boards(carcass.length)
  const unit = selectedUnit(project, selection)
  if (unit) return unit.name
  if (selection.length === 1) return project.panels.find((p) => p.id === selection[0])?.name ?? ''
  return boards(selection.length)
}

/** Actions on the selection, floating at the bottom of the 3D view while something is selected. */
export function SelectionBar() {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const clipboard = useUiStore((s) => s.clipboard)
  const placing = useUiStore((s) => s.placing)
  const tool = useUiStore((s) => s.duplicating?.mode)
  const { common, toolbar: t } = useT()
  const any = selection.length > 0
  if (!any && !clipboard && tool !== 'move' && tool !== 'copy') return null
  const room = !!project.room?.enabled

  return (
    <div className="selection-bar float-bar" role="toolbar" aria-label={t.selection}>
      {any && <span className="selection-bar__label">{selectionLabel(project, selection, t.selectedBoards)}</span>}
      {any && (
        <button className="icon" onClick={copySelection} aria-label={t.copy} data-tip={tip(t.copy, 'Ctrl+C', t.copyTitle)} data-tip-pos="top">
          <ClipboardCopy {...ic} />
        </button>
      )}
      {clipboard && (
        <button
          className="icon"
          aria-pressed={placing === 'paste'}
          onClick={() => (placing === 'paste' ? useUiStore.getState().setPlacing(null) : startPaste())}
          aria-label={`${t.paste} (${clipboard.length})`}
          data-tip={tip(`${t.paste} (${clipboard.length})`, 'Ctrl+V', t.pasteTitle)}
          data-tip-pos="top"
        >
          <ClipboardPaste {...ic} />
        </button>
      )}
      {(any || tool === 'move') && (
        <button
          className="icon"
          aria-pressed={tool === 'move'}
          onClick={toggleMove}
          aria-label={t.move}
          data-tip={tip(t.move, 'G', t.moveTitle)}
          data-tip-pos="top"
        >
          <Move {...ic} />
        </button>
      )}
      {(any || tool === 'copy') && (
        <button
          className="icon"
          aria-pressed={tool === 'copy'}
          onClick={toggleDuplicate}
          aria-label={t.duplicate}
          data-tip={tip(t.duplicate, 'Ctrl+D', t.duplicateTitle)}
          data-tip-pos="top"
        >
          <CopyPlus {...ic} />
        </button>
      )}
      {any && (
        <button
          className="icon"
          onClick={() => useUiStore.getState().setSelection(connectedTo(project, selection))}
          aria-label={t.selectJoined}
          data-tip={tip(t.selectJoined, undefined, t.selectJoinedTitle)}
          data-tip-pos="top"
        >
          <Link2 {...ic} />
        </button>
      )}
      {any && room && (
        <button
          className="icon"
          onClick={() => handleResult(useProjectStore.getState().centerInRoom(selection))}
          aria-label={t.centerInRoom}
          data-tip={tip(t.centerInRoom, undefined, t.centerInRoomTitle)}
          data-tip-pos="top"
        >
          <AlignHorizontalSpaceAround {...ic} />
        </button>
      )}
      {any && (
        <>
          <span className="selection-bar__sep" aria-hidden />
          <button
            className="icon danger"
            onClick={() => {
              useProjectStore.getState().deletePanels(selection)
              useUiStore.getState().setSelection([])
            }}
            aria-label={common.delete}
            data-tip={t.deleteTitle}
            data-tip-pos="top"
            data-tip-align="end"
          >
            <Trash2 {...ic} />
          </button>
        </>
      )}
    </div>
  )
}
