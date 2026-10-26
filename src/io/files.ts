import type { Project } from '../model/types'
import type { CutListSummary } from '../model/cutlist'
import { fmt } from '../model/geometry'

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const safeName = (name: string) => name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'projekt'

export function saveProjectFile(project: Project) {
  download(`${safeName(project.name)}.cabinet.json`, JSON.stringify(project, null, 2), 'application/json')
}

export async function readProjectFile(file: File): Promise<Project> {
  const data = JSON.parse(await file.text())
  if (!data || !Array.isArray(data.panels)) throw new Error('Soubor není projekt Cabinet Creator.')
  return data as Project
}

/** CSV for Excel in Czech locale: semicolon separator, decimal comma, UTF-8 BOM. */
export function cutListCsv(list: CutListSummary): string {
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? fmt(v) : v
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const band = (b: { name: string } | null) => b?.name ?? ''
  const rows: (string | number)[][] = [
    [
      'Č.',
      'Název',
      'Materiál',
      'Délka nářez',
      'Šířka nářez',
      'Tloušťka',
      'Ks',
      'Hrana D1',
      'Hrana D2',
      'Hrana Š1',
      'Hrana Š2',
      'Léto',
      'Hotová délka',
      'Hotová šířka',
    ],
    ...list.groups.map((g, i) => [
      i + 1,
      g.names.join(', '),
      g.material.name,
      g.cutLength,
      g.cutWidth,
      g.thickness,
      g.count,
      band(g.edgesLength[0]),
      band(g.edgesLength[1]),
      band(g.edgesWidth[0]),
      band(g.edgesWidth[1]),
      g.grain ? 'po délce' : '',
      g.length,
      g.width,
    ]),
  ]
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n')
}

export function exportCutListCsv(project: Project, list: CutListSummary) {
  download(`${safeName(project.name)} – kusovník.csv`, cutListCsv(list), 'text/csv;charset=utf-8')
}
