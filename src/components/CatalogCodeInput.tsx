import { useEffect, useMemo, useState } from 'react'
import { loadDemosCatalog, searchCatalog, type CatalogItem } from '../model/catalog'
import { fmt } from '../model/geometry'
import { locale, useT } from '../i18n'

interface Props {
  value: string | undefined
  kind: CatalogItem['kind']
  /** Thickness of the material or band, to flag a catalog item of a different one. */
  thickness: number
  onCommit: (code: string | undefined, item?: CatalogItem) => void
}

const price = (x: CatalogItem) =>
  `${x.price.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Kč/${x.unit}`

/**
 * Supplier code field that searches the Demos price list by code or name ("dijon 18") and
 * shows the matched item below. A code not in the list can still be typed by hand.
 */
export function CatalogCodeInput({ value, kind, thickness, onCommit }: Props) {
  const t = useT().catalog
  const [items, setItems] = useState<CatalogItem[] | null>(null)
  const [text, setText] = useState(value ?? '')
  const [shown, setShown] = useState(value)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  if (shown !== value) {
    setShown(value)
    setText(value ?? '')
  }

  // Codes set earlier need the catalog for the description line.
  useEffect(() => {
    if (value) void loadDemosCatalog().then(setItems)
  }, [value])

  const matches = useMemo(() => (items && open ? searchCatalog(items, text, kind) : []), [items, open, text, kind])
  const current = value ? items?.find((x) => x.code === value && x.kind === kind) : undefined

  const pick = (x: CatalogItem) => {
    setOpen(false)
    setText(x.code)
    onCommit(x.code, x)
  }
  const commit = () => {
    setOpen(false)
    const code = text.trim() || undefined
    if (code !== value) onCommit(code)
  }

  return (
    <div className="catalog">
      <input
        className="code-input"
        role="combobox"
        aria-expanded={open && matches.length > 0}
        value={text}
        placeholder={t.placeholder}
        onFocus={() => void loadDemosCatalog().then(setItems)}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const n = matches.length
            if (n) setActive((active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
          } else if (e.key === 'Enter') {
            // a pick commits by itself; blurring in the same event would commit the stale query
            if (open && matches[active]) pick(matches[active])
            else e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            setOpen(false)
            setText(value ?? '')
          }
        }}
      />
      {current && (
        <div className="catalog__info" title={current.name}>
          <div>{current.name}</div>
          <div>
            {price(current)}
            {current.t !== undefined && current.t !== thickness && (
              <span className="catalog__warn">{t.otherThickness(fmt(current.t))}</span>
            )}
          </div>
        </div>
      )}
      {open && matches.length > 0 && (
        <ul className="catalog__list" role="listbox">
          {matches.map((x, i) => (
            <li
              key={x.code}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              // mousedown, not click: the input's blur would close the list first
              onMouseDown={(e) => {
                e.preventDefault()
                pick(x)
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="catalog__code">{x.code}</span>
              <span className="catalog__name">{x.name}</span>
              <span className="catalog__price">{price(x)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
