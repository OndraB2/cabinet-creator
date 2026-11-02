import { Languages } from 'lucide-react'
import { LANGS, setLang, useLang, useT } from '../i18n'
import { ic } from './ui'

/** CS / EN, always in sight (end of the toolbar, top of the phone page), so a visitor finds their language right away. */
export function LangSwitch() {
  const lang = useLang((s) => s.lang)
  const { lang: t } = useT()
  return (
    <span className="segmented lang-switch" role="group" aria-label={t.title} data-tip={t.title}>
      <Languages {...ic} aria-hidden />
      {LANGS.map((l) => (
        <button key={l} className="small" aria-pressed={lang === l} onClick={() => setLang(l)}>
          {t[l]}
        </button>
      ))}
    </span>
  )
}
