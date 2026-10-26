import { useRef } from 'react'
import { useStore } from 'zustand'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { copySelection, handleResult, startPaste } from '../store/actions'
import { jointBetween } from '../model/joints'
import { DEFAULT_ROOM } from '../model/defaults'
import { readProjectFile, saveProjectFile } from '../io/files'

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
  const { selection, tab, setTab, openDialog, setSelection, notify, fit, placing, setPlacing, clipboard } = useUiStore()
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  const fileRef = useRef<HTMLInputElement>(null)

  const two = selection.length === 2
  const joined = two && !!jointBetween(project, selection[0], selection[1])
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
            aria-label="Název projektu"
          />
        </div>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'design'} onClick={() => setTab('design')}>
            Návrh
          </button>
          <button role="tab" aria-selected={tab === 'cutlist'} onClick={() => setTab('cutlist')}>
            Kusovník
          </button>
        </div>

        <div className="toolbar__group toolbar__group--end">
          <button disabled={!canUndo} onClick={() => useProjectStore.temporal.getState().undo()} title="Zpět (Ctrl+Z)">
            ↶
          </button>
          <button disabled={!canRedo} onClick={() => useProjectStore.temporal.getState().redo()} title="Znovu (Ctrl+Y)">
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
            Místnost…
          </button>
          <button onClick={() => openDialog('materials')}>Materiály</button>
          <button
            onClick={() => {
              if (project.panels.length && !confirm('Zahodit aktuální projekt a začít nový?')) return
              store.newProject()
              setSelection([])
              fit()
            }}
          >
            Nový
          </button>
          <button onClick={() => fileRef.current?.click()}>Otevřít</button>
          <button onClick={() => saveProjectFile(project)}>Uložit</button>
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
                notify(err instanceof Error ? err.message : 'Soubor nejde načíst.')
              }
            }}
          />
        </div>
      </div>
      {tab === 'design' && (
        <div className="toolbar__row toolbar__row--tools">
          <div className="toolbar__group">
            <span className="toolbar__label">Přidat</span>
            <button onClick={() => handleResult(store.addPanel('side'))} title="Svislá deska (bok)">
              Bok
            </button>
            <button onClick={() => handleResult(store.addPanel('horizontal'))} title="Vodorovná deska (dno, police)">
              Vodorovná
            </button>
            <button onClick={() => handleResult(store.addPanel('back'))} title="Deska v rovině čela (záda, dvířka)">
              Čelní
            </button>
            <button className="primary" onClick={() => openDialog('carcass')}>
              Korpus…
            </button>
          </div>

          <div className="toolbar__group">
            <span className="toolbar__label">Dovnitř</span>
            <button
              aria-pressed={placing === 'shelf'}
              onClick={() => setPlacing(placing === 'shelf' ? null : 'shelf')}
              title="Najeď do skříňky a klikni – police vyplní přihrádku"
            >
              + Police
            </button>
            <button
              aria-pressed={placing === 'partition'}
              onClick={() => setPlacing(placing === 'partition' ? null : 'partition')}
              title="Najeď do skříňky a klikni – příčka vyplní přihrádku"
            >
              + Příčka
            </button>
            <button
              aria-pressed={placing === 'drawer'}
              onClick={() => setPlacing(placing === 'drawer' ? null : 'drawer')}
              title="Najeď do přihrádky a klikni – šuplíky ji vyplní"
            >
              + Šuplíky
            </button>
          </div>

          <div className="toolbar__group">
            <span className="toolbar__label">Spoje</span>
            <button
              disabled={!two || joined}
              onClick={() => handleResult(store.join(selection[0], selection[1]))}
              title="Spojí 2 vybrané desky. První vybraná deska přesahuje (jde přes konec druhé)."
            >
              Spojit
            </button>
            <button
              disabled={!joined}
              onClick={() => handleResult(store.swap(selection[0], selection[1]))}
              title="Prohodí, která deska ve spoji přesahuje"
            >
              Prohodit přesah
            </button>
            <button
              disabled={!two}
              onClick={() => openDialog('insert')}
              title="Vybere 2 rovnoběžné desky a vloží mezi ně polici, příčku nebo záda"
            >
              Vložit mezi…
            </button>
          </div>

          <div className="toolbar__group">
            <button
              disabled={!any}
              onClick={copySelection}
              title="Zkopíruje vybrané police/příčky pro vložení do jiné skříně (Ctrl+C)"
            >
              Kopírovat
            </button>
            <button
              disabled={!clipboard}
              aria-pressed={placing === 'paste'}
              onClick={() => (placing === 'paste' ? setPlacing(null) : startPaste())}
              title="Vloží zkopírované police/příčky – klikni do skříně (Ctrl+V)"
            >
              Vložit{clipboard ? ` (${clipboard.length})` : ''}
            </button>
            <button disabled={!any} onClick={() => handleResult(store.duplicatePanels(selection))}>
              Duplikovat
            </button>
            <button disabled={!any} onClick={() => setSelection(connectedTo(selection))} title="Vybere celý korpus">
              Vybrat spojené
            </button>
            <button
              disabled={!any || !project.room?.enabled}
              onClick={() => handleResult(store.centerInRoom(selection))}
              title={
                project.room?.enabled
                  ? 'Posune vybrané skříně doprostřed mezi levou a pravou stěnu místnosti'
                  : 'Funguje se zapnutou místností (Místnost…)'
              }
            >
              Na střed místnosti
            </button>
            <button
              disabled={!any}
              className="danger"
              onClick={() => {
                store.deletePanels(selection)
                setSelection([])
              }}
            >
              Smazat
            </button>
          </div>
        </div>
      )}
    </header>
  )
}
