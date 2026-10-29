import { useRef } from 'react'
import { useStore } from 'zustand'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { copySelection, handleResult, startPaste, toggleDuplicate, toggleMove } from '../store/actions'
import { DEFAULT_ROOM } from '../model/defaults'
import { readProjectFile, saveProjectFile } from '../io/files'
import { LANGS, setLang, useLang, useT } from '../i18n'

/** All panels connected to the selection through joints. */
function connectedTo(ids: string[]): string[] {
  const { joints } = useProjectStore.getState().project
  const seen = new Set(ids)
  const stack = [...ids]
  while (stack.length) {
    const id = stack.pop()!
    for (const j of joints) {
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

export function Toolbar() {
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState()
  const { selection, tab, setTab, openDialog, setSelection, notify, fit, placing, setPlacing, clipboard, measuring, setMeasuring } =
    useUiStore()
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  const fileRef = useRef<HTMLInputElement>(null)
  const lang = useLang((s) => s.lang)
  const tool = useUiStore((s) => s.duplicating?.mode)
  const { lang: langT, common, errors, toolbar: t } = useT()

  const any = selection.length > 0

  return (
    <header className="toolbar">
      <div className="toolbar__row">
        <div className="toolbar__brand">
          <span className="logo" aria-hidden>
            ▦
          </span>
          <input
            className="project-name"
            value={project.name}
            onChange={(e) => store.rename(e.target.value)}
            aria-label={t.projectName}
          />
        </div>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'design'} onClick={() => setTab('design')}>
            {t.design}
          </button>
          <button role="tab" aria-selected={tab === 'cutlist'} onClick={() => setTab('cutlist')}>
            {t.cutList}
          </button>
        </div>

        <div className="toolbar__group toolbar__group--end">
          <button disabled={!canUndo} onClick={() => useProjectStore.temporal.getState().undo()} title={t.undo}>
            ↶
          </button>
          <button disabled={!canRedo} onClick={() => useProjectStore.temporal.getState().redo()} title={t.redo}>
            ↷
          </button>
          <button
            onClick={() => {
              // First time: create the room right away, so it shows while the dialog is open.
              if (!project.room) {
                store.setRoom({ ...DEFAULT_ROOM, enabled: true })
                fit()
              }
              openDialog('room')
            }}
            aria-pressed={!!project.room?.enabled}
          >
            {t.room}
          </button>
          <button onClick={() => openDialog('materials')}>{t.materials}</button>
          <button
            onClick={() => {
              if (project.panels.length && !confirm(t.confirmNew)) return
              store.newProject()
              setSelection([])
              fit()
            }}
          >
            {t.new}
          </button>
          <button onClick={() => fileRef.current?.click()}>{t.open}</button>
          <button onClick={() => saveProjectFile(project)}>{t.save}</button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                store.load(await readProjectFile(file))
                setSelection([])
                fit()
              } catch (err) {
                notify(err instanceof Error ? err.message : errors.cannotRead)
              }
            }}
          />
          <span className="segmented" role="group" aria-label={langT.title} title={langT.title}>
            {LANGS.map((l) => (
              <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
                {langT[l]}
              </button>
            ))}
          </span>
        </div>
      </div>
      {tab === 'design' && (
        <div className="toolbar__row toolbar__row--tools">
          <div className="toolbar__group">
            <span className="toolbar__label">{t.add}</span>
            <button onClick={() => handleResult(store.addPanel('side'))} title={t.sideTitle}>
              {t.side}
            </button>
            <button onClick={() => handleResult(store.addPanel('horizontal'))} title={t.horizontalTitle}>
              {t.horizontal}
            </button>
            <button onClick={() => handleResult(store.addPanel('back'))} title={t.frontalTitle}>
              {t.frontal}
            </button>
            <button className="primary" onClick={() => openDialog('carcass')}>
              {t.carcass}
            </button>
          </div>

          <div className="toolbar__group">
            <span className="toolbar__label">{t.inside}</span>
            <button
              aria-pressed={placing === 'shelf'}
              onClick={() => setPlacing(placing === 'shelf' ? null : 'shelf')}
              title={t.shelfTitle}
            >
              {t.shelf}
            </button>
            <button
              aria-pressed={placing === 'partition'}
              onClick={() => setPlacing(placing === 'partition' ? null : 'partition')}
              title={t.partitionTitle}
            >
              {t.partition}
            </button>
            <button
              aria-pressed={placing === 'drawer'}
              onClick={() => setPlacing(placing === 'drawer' ? null : 'drawer')}
              title={t.drawersTitle}
            >
              {t.drawers}
            </button>
            <button
              aria-pressed={placing === 'doors'}
              onClick={() => setPlacing(placing === 'doors' ? null : 'doors')}
              title={t.doorsTitle}
            >
              {t.doors}
            </button>
          </div>

          <div className="toolbar__group">
            <button onClick={() => openDialog('library')} title={t.libraryTitle}>
              {t.library}
            </button>
            <button
              aria-pressed={measuring}
              onClick={() => setMeasuring(!measuring)}
              title={t.measureTitle}
            >
              {t.measure}
            </button>
          </div>

          <div className="toolbar__group">
            <button
              disabled={!any}
              onClick={copySelection}
              title={t.copyTitle}
            >
              {t.copy}
            </button>
            <button
              disabled={!clipboard}
              aria-pressed={placing === 'paste'}
              onClick={() => (placing === 'paste' ? setPlacing(null) : startPaste())}
              title={t.pasteTitle}
            >
              {t.paste}{clipboard ? ` (${clipboard.length})` : ''}
            </button>
            <button disabled={!any && tool !== 'move'} aria-pressed={tool === 'move'} onClick={toggleMove} title={t.moveTitle}>
              {t.move}
            </button>
            <button disabled={!any && tool !== 'copy'} aria-pressed={tool === 'copy'} onClick={toggleDuplicate} title={t.duplicateTitle}>
              {t.duplicate}
            </button>
            <button disabled={!any} onClick={() => setSelection(connectedTo(selection))} title={t.selectJoinedTitle}>
              {t.selectJoined}
            </button>
            <button
              disabled={!any || !project.room?.enabled}
              onClick={() => handleResult(store.centerInRoom(selection))}
              title={project.room?.enabled ? t.centerInRoomTitle : t.centerNeedsRoom}
            >
              {t.centerInRoom}
            </button>
            <button
              disabled={!any}
              className="danger"
              onClick={() => {
                store.deletePanels(selection)
                setSelection([])
              }}
            >
              {common.delete}
            </button>
          </div>
        </div>
      )}
    </header>
  )
}
