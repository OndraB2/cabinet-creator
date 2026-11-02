import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from 'zustand'
import { ChevronDown, FilePlus2, FolderOpen, House, Layers, Library, Redo2, Ruler, Save, Undo2 } from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { handleResult } from '../store/actions'
import { DEFAULT_ROOM } from '../model/defaults'
import { readProjectFile, saveProjectFile } from '../io/files'
import { LANGS, setLang, useLang, useT } from '../i18n'
import {
  CarcassIcon,
  DoorsIcon,
  DrawersIcon,
  FrontalIcon,
  HorizontalIcon,
  PartitionIcon,
  ShelfIcon,
  SideIcon,
} from './icons'
import { ic, tip } from './ui'

function Tool({
  icon,
  label,
  tooltip,
  onClick,
  pressed,
  primary,
  secondary,
  align,
}: {
  icon: ReactNode
  label: string
  tooltip: string
  onClick: () => void
  pressed?: boolean
  primary?: boolean
  /** Goes icon-only first when the bar gets narrow. */
  secondary?: boolean
  align?: 'start' | 'end'
}) {
  return (
    <button
      className={['tool', secondary && 'tool--secondary', primary && 'primary'].filter(Boolean).join(' ')}
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      data-tip={tooltip}
      data-tip-align={align}
    >
      {icon}
      <span className="tool__text">{label}</span>
    </button>
  )
}

/** New, open, save and the language, in one menu: used rarely, so out of the way. */
function FileMenu({ onOpen }: { onOpen: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const project = useProjectStore((s) => s.project)
  const lang = useLang((s) => s.lang)
  const { lang: langT, toolbar: t } = useT()

  useEffect(() => {
    if (!open) return
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const run = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }

  return (
    <div
      className="menu"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
        }
        if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
          const i = items.indexOf(document.activeElement as HTMLButtonElement)
          items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
          e.preventDefault()
        }
      }}
    >
      <button className="tool" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <FolderOpen {...ic} />
        <span className="tool__text">{t.file}</span>
        <ChevronDown {...ic} size={14} />
      </button>
      {open && (
        <ul className="menu__list" role="menu" aria-label={t.file}>
          <li role="none">
            <button
              role="menuitem"
              onClick={run(() => {
                if (project.panels.length && !confirm(t.confirmNew)) return
                useProjectStore.getState().newProject()
                useUiStore.getState().setSelection([])
                useUiStore.getState().fit()
              })}
            >
              <FilePlus2 {...ic} />
              {t.new}
            </button>
          </li>
          <li role="none">
            <button role="menuitem" onClick={run(onOpen)}>
              <FolderOpen {...ic} />
              {t.open}
            </button>
          </li>
          <li role="none">
            <button role="menuitem" onClick={run(() => saveProjectFile(project))}>
              <Save {...ic} />
              {t.save}
              <kbd>Ctrl+S</kbd>
            </button>
          </li>
          <li role="separator" className="menu__sep" />
          <li role="none" className="menu__row">
            {langT.title}
            <span className="segmented" role="group" aria-label={langT.title}>
              {LANGS.map((l) => (
                <button key={l} className="small" aria-pressed={lang === l} onClick={() => setLang(l)}>
                  {langT[l]}
                </button>
              ))}
            </span>
          </li>
        </ul>
      )}
    </div>
  )
}

export function Toolbar() {
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState()
  const { tab, setTab, openDialog, setSelection, notify, fit, placing, setPlacing, measuring, setMeasuring } = useUiStore()
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  const fileRef = useRef<HTMLInputElement>(null)
  const { errors, toolbar: t } = useT()
  const place = (kind: 'shelf' | 'partition' | 'drawer' | 'doors') => () => setPlacing(placing === kind ? null : kind)

  return (
    <header className="toolbar">
      <div className="toolbar__brand">
        <span className="logo" aria-hidden>
          <CarcassIcon />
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

      {tab === 'design' && (
        <div className="toolbar__tools" role="toolbar" aria-label={t.tools}>
          <div className="toolbar__group" role="group" aria-label={t.add}>
            <span className="toolbar__label" aria-hidden>
              {t.add}
            </span>
            <Tool
              icon={<SideIcon />}
              label={t.side}
              tooltip={tip(t.side, undefined, t.sideTitle)}
              onClick={() => handleResult(store.addPanel('side'))}
            />
            <Tool
              icon={<HorizontalIcon />}
              label={t.horizontal}
              tooltip={tip(t.horizontal, undefined, t.horizontalTitle)}
              onClick={() => handleResult(store.addPanel('horizontal'))}
            />
            <Tool
              icon={<FrontalIcon />}
              label={t.frontal}
              tooltip={tip(t.frontal, undefined, t.frontalTitle)}
              onClick={() => handleResult(store.addPanel('back'))}
            />
            <Tool
              icon={<CarcassIcon />}
              label={t.carcass}
              tooltip={tip(t.carcass, 'K', t.carcassTitle)}
              primary={project.panels.length === 0}
              onClick={() => openDialog('carcass')}
            />
          </div>

          <div className="toolbar__group" role="group" aria-label={t.inside}>
            <span className="toolbar__label" aria-hidden>
              {t.inside}
            </span>
            <Tool
              icon={<ShelfIcon />}
              label={t.shelf}
              tooltip={tip(t.shelf, 'P', t.shelfTitle)}
              pressed={placing === 'shelf'}
              onClick={place('shelf')}
            />
            <Tool
              icon={<PartitionIcon />}
              label={t.partition}
              tooltip={tip(t.partition, 'R', t.partitionTitle)}
              pressed={placing === 'partition'}
              onClick={place('partition')}
            />
            <Tool
              icon={<DrawersIcon />}
              label={t.drawers}
              tooltip={tip(t.drawers, 'S', t.drawersTitle)}
              pressed={placing === 'drawer'}
              onClick={place('drawer')}
            />
            <Tool
              icon={<DoorsIcon />}
              label={t.doors}
              tooltip={tip(t.doors, 'D', t.doorsTitle)}
              pressed={placing === 'doors'}
              onClick={place('doors')}
            />
          </div>

          <div className="toolbar__group">
            <Tool
              icon={<Library {...ic} />}
              label={t.library}
              tooltip={tip(t.library, 'L', t.libraryTitle)}
              secondary
              onClick={() => openDialog('library')}
            />
            <Tool
              icon={<Ruler {...ic} />}
              label={t.measure}
              tooltip={tip(t.measure, 'M', t.measureTitle)}
              secondary
              pressed={measuring}
              onClick={() => setMeasuring(!measuring)}
            />
          </div>
        </div>
      )}

      <div className="toolbar__group toolbar__group--end">
        <button
          className="icon"
          disabled={!canUndo}
          onClick={() => useProjectStore.temporal.getState().undo()}
          aria-label={t.undo}
          data-tip={t.undo}
        >
          <Undo2 {...ic} />
        </button>
        <button
          className="icon"
          disabled={!canRedo}
          onClick={() => useProjectStore.temporal.getState().redo()}
          aria-label={t.redo}
          data-tip={t.redo}
        >
          <Redo2 {...ic} />
        </button>
        <Tool
          icon={<House {...ic} />}
          label={t.room}
          tooltip={tip(t.room, undefined, t.roomTitle)}
          secondary
          pressed={!!project.room?.enabled}
          onClick={() => {
            // First time: create the room right away, so it shows while the dialog is open.
            if (!project.room) {
              store.setRoom({ ...DEFAULT_ROOM, enabled: true })
              fit()
            }
            openDialog('room')
          }}
        />
        <Tool
          icon={<Layers {...ic} />}
          label={t.materials}
          tooltip={tip(t.materials, undefined, t.materialsTitle)}
          secondary
          align="end"
          onClick={() => openDialog('materials')}
        />
        <FileMenu onOpen={() => fileRef.current?.click()} />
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
      </div>
    </header>
  )
}
