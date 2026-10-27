// Converts the Demos price list export ("Export ceníku.csv") into src/data/demos-catalog.json,
// the catalog the Materials dialog searches for supplier codes.
//   pnpm catalog:demos "Export ceníku.csv"
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = process.argv[2] ?? 'Export ceníku.csv'
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/demos-catalog.json')

/** Comma-separated, double-quoted fields with "" escapes. */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const endField = () => {
    row.push(field)
    field = ''
  }
  const endRow = () => {
    endField()
    rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += c
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') endField()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else field += c
  }
  if (field || row.length) endRow()
  return rows
}

/** "    1 641,55" → 1641.55 */
const num = (s) => Number(s.replace(/\s/g, '').replace(',', '.'))

/** Board "…2800/2070/18,5" → 18.5; band "…23/0,8" → 0.8; otherwise undefined. */
function thickness(name, kind) {
  const m = kind === 'board' ? name.match(/\d+\/\d+\/(\d+(?:,\d+)?)\s*$/) : name.match(/\d+\/(\d+(?:,\d+)?)\s*$/)
  return m ? num(m[1]) : undefined
}

const [header, ...rows] = parseCsv(readFileSync(src, 'utf8').replace(/^﻿/, ''))
const col = (name) => {
  const i = header.indexOf(name)
  if (i < 0) throw new Error(`Sloupec ${name} v ${src} chybí.`)
  return i
}
const GROUP = col('Kod_skupiny_stromu_sortimentu')
const NAME = col('Nazev_sortimentu')
const PRICE = col('Cena_mj_po_sleve')
const UNIT = col('Mj')
const CODE = col('Cislo_zbozi_logisticky_komplet')

// Group codes: 2… boards, 3… edge bands. Samples (201009) and accessories (301009) are not ordered by size.
const SKIP = new Set(['201009', '301009'])
const items = new Map()
for (const r of rows) {
  if (r.length <= CODE || !r[CODE] || SKIP.has(r[GROUP])) continue
  const kind = r[GROUP].startsWith('2') ? 'board' : r[GROUP].startsWith('3') ? 'band' : null
  if (!kind || items.has(r[CODE])) continue // some boards are listed in two groups
  const name = r[NAME].replace(/\s+/g, ' ').trim()
  const t = thickness(name, kind)
  items.set(r[CODE], { code: r[CODE], name, kind, unit: r[UNIT], price: num(r[PRICE]), ...(t ? { t } : {}) })
}

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify([...items.values()]))
const count = (k) => [...items.values()].filter((x) => x.kind === k).length
console.log(`${items.size} položek (${count('board')} desek, ${count('band')} hran) → ${out}`)
