import { useState } from 'react'
import { evalExpr } from '../model/expr'
import { fmt } from '../model/geometry'
import type { Axis } from '../model/types'

interface Props {
  value: number
  onCommit: (v: number) => void
  disabled?: boolean
  min?: number
  title?: string
  suffix?: string
  /** Tags the field with its axis, in the colour of that axis in the 3D view. */
  axis?: Axis
  /** Accessible name when no visible label wraps the field. */
  label?: string
}

/** Number field that accepts arithmetic ("600-2*18") and commits on Enter or blur. */
export function NumInput({ value, onCommit, disabled, min, title, suffix = 'mm', axis, label }: Props) {
  const [text, setText] = useState(fmt(value))
  const [invalid, setInvalid] = useState(false)
  const [shown, setShown] = useState(value)

  // Reset the text when the value changes from outside (undo, joints, …).
  if (shown !== value) {
    setShown(value)
    setText(fmt(value))
    setInvalid(false)
  }

  const commit = () => {
    const v = evalExpr(text)
    if (v === null || (min !== undefined && v < min)) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    const rounded = Math.round(v * 10) / 10
    if (rounded !== value) onCommit(rounded)
    else setText(fmt(value))
  }

  return (
    <span className={`num-input${invalid ? ' num-input--invalid' : ''}`} title={title}>
      {axis && (
        <span className={`num-input__axis num-input__axis--${axis}`} aria-hidden>
          {axis.toUpperCase()}
        </span>
      )}
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={text}
        disabled={disabled}
        inputMode="decimal"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Enter confirms and leaves the field, so keyboard shortcuts work again right away.
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setText(fmt(value))
        }}
      />
      {suffix && <span className="num-input__suffix">{suffix}</span>}
    </span>
  )
}
