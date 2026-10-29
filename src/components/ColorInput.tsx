import { useEffect, useRef, useState } from 'react'

type Latest = { current: { value: string; onCommit: (color: string) => void } }

const commitFrom = (el: HTMLInputElement | null, latest: Latest) => {
  if (el && el.value !== latest.current.value) latest.current.onCommit(el.value)
}

/**
 * A colour field that commits once the colour is chosen – the picker closed or the field left –
 * not on every move in the picker: each commit recolours and redraws every board with that
 * material and adds a step to the undo history. Meanwhile only the swatch follows.
 */
export function ColorInput({ value, onCommit }: { value: string; onCommit: (color: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    setDraft(value)
  }
  const ref = useRef<HTMLInputElement>(null)
  const latest = useRef({ value, onCommit })
  useEffect(() => {
    latest.current = { value, onCommit }
  })

  // The native change event comes when the picker closes; React's onChange is the input event,
  // which comes on every move in it.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onChange = () => commitFrom(el, latest)
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [])

  return (
    <input
      ref={ref}
      type="color"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commitFrom(ref.current, latest)}
    />
  )
}
