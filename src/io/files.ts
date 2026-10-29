import type { Project } from '../model/types'
import type { CutListSummary } from '../model/cutlist'
import { fmt } from '../model/geometry'
import { isCabinetTemplate, type CabinetTemplate } from '../model/cabinetFile'
import { tr } from '../i18n'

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
  if (!data || !Array.isArray(data.panels)) throw new Error(tr().errors.notAProject)
  return data as Project
}

/** One cabinet from the library, to keep or pass on. */
export function saveCabinetFile(cabinet: CabinetTemplate) {
  download(`${safeName(cabinet.name)}.unit.json`, JSON.stringify(cabinet, null, 2), 'application/json')
}

export async function readCabinetFile(file: File): Promise<CabinetTemplate> {
  const data = JSON.parse(await file.text())
  if (!isCabinetTemplate(data)) throw new Error(tr().library.notACabinet)
  return data
}

/**
 * CSV for Excel in the language's locale (Czech: semicolon separator, decimal comma;
 * English: comma separator, decimal point), UTF-8 BOM.
 */
export function cutListCsv(list: CutListSummary): string {
  const { common, cutList: t } = tr()
  const sep = t.csv.separator
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? fmt(v) : v
    return s.includes(sep) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const band = (b: { name: string } | null) => b?.name ?? ''
  const rows: (string | number)[][] = [
    [
      t.no,
      common.name,
      common.material,
      t.csv.cutLength,
      t.csv.cutWidth,
      common.thickness,
      ...[...t.edgeLength, ...t.edgeWidth].map(t.csv.edge),
      t.grain,
      t.csv.finishedLength,
      t.csv.finishedWidth,
      t.pcs,
    ],
    ...list.groups.map((g, i) => [
      i + 1,
      g.names.join(', '),
      g.material.name,
      g.cutLength,
      g.cutWidth,
      g.thickness,
      band(g.edgesLength[0]),
      band(g.edgesLength[1]),
      band(g.edgesWidth[0]),
      band(g.edgesWidth[1]),
      g.grain ? t.alongLength : '',
      g.length,
      g.width,
      g.count,
    ]),
  ]
  return '﻿' + rows.map((r) => r.map(cell).join(sep)).join('\r\n')
}

/** Column order of the Demos cutting import (the file itself has no header row). */
export const DEMOS_COLUMNS = [
  'kód sortimentu',
  'název dílce',
  'délka',
  'šířka',
  'množství',
  'má léta',
  'kód sort. hrana přední',
  'kód sort. hrana zadní',
  'kód sort. hrana levá',
  'kód sort. hrana pravá',
  'tuplovaná deska',
  'poznámka',
]

/**
 * Cutting order for Demos: finished sizes (they deduct the edge banding themselves), edges
 * by supplier code – front/back on the long sides, left/right on the short ones. A material
 * without a code is named in the note so the order can still be completed by hand.
 * Format of their sample import_dilcu_cz.csv: no header, semicolons, no quoting, decimal comma,
 * UTF-8 without BOM, CRLF – a header line or a comma separator fails every row. Czech whatever
 * the app language: the format is theirs.
 */
export function demosCsv(list: CutListSummary): string {
  // no quoting in their format: keep separators and line breaks out of the text
  const text = (s: string) => s.replace(/;/g, ',').replace(/[\r\n]+/g, ' ')
  const code = (b: { code?: string } | null) => b?.code ?? ''
  return list.groups
    .map((g) =>
      [
        g.material.code ?? '',
        text(g.names.join(', ')),
        fmt(g.length, 'cs-CZ'),
        fmt(g.width, 'cs-CZ'),
        g.count,
        g.grain ? 'ano' : 'ne',
        code(g.edgesLength[0]),
        code(g.edgesLength[1]),
        code(g.edgesWidth[0]),
        code(g.edgesWidth[1]),
        'ne',
        g.material.code ? '' : text(`materiál: ${g.material.name}`),
      ].join(';'),
    )
    .join('\r\n')
}

/** Materials and bands in the list that have no supplier code yet. */
export function missingCodes(list: CutListSummary): string[] {
  const names = new Set<string>()
  for (const g of list.groups) {
    if (!g.material.code) names.add(g.material.name)
    for (const e of [...g.edgesLength, ...g.edgesWidth]) if (e && !e.code) names.add(e.name)
  }
  return [...names]
}

export function exportDemosCsv(project: Project, list: CutListSummary) {
  download(`${safeName(project.name)} – Demos.csv`, demosCsv(list), 'text/csv;charset=utf-8')
}

export function exportCutListCsv(project: Project, list: CutListSummary) {
  download(`${safeName(project.name)} – ${tr().cutList.csv.fileName}.csv`, cutListCsv(list), 'text/csv;charset=utf-8')
}
