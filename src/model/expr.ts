/**
 * Evaluate a simple arithmetic expression for dimension inputs, e.g. "600-2*18" or "(720-36)/3".
 * Accepts decimal comma. Returns null when the input is not a valid expression.
 */
export function evalExpr(input: string): number | null {
  const s = input.replace(/\s+/g, '').replace(/,/g, '.')
  if (!s) return null
  let i = 0

  const number = (): number | null => {
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i))
    if (!m) return null
    i += m[0].length
    return parseFloat(m[0])
  }
  const factor = (): number | null => {
    if (s[i] === '-') {
      i++
      const v = factor()
      return v === null ? null : -v
    }
    if (s[i] === '+') {
      i++
      return factor()
    }
    if (s[i] === '(') {
      i++
      const v = sum()
      if (v === null || s[i] !== ')') return null
      i++
      return v
    }
    return number()
  }
  const product = (): number | null => {
    let v = factor()
    while (v !== null && (s[i] === '*' || s[i] === '/')) {
      const op = s[i++]
      const r = factor()
      if (r === null) return null
      v = op === '*' ? v * r : v / r
    }
    return v
  }
  const sum = (): number | null => {
    let v = product()
    while (v !== null && (s[i] === '+' || s[i] === '-')) {
      const op = s[i++]
      const r = product()
      if (r === null) return null
      v = op === '+' ? v + r : v - r
    }
    return v
  }

  const v = sum()
  return v !== null && i === s.length && Number.isFinite(v) ? v : null
}
