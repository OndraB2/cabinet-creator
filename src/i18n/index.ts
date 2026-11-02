import { create } from 'zustand'
import { loadStored, saveStored } from '../storage'
import { cs, type Messages } from './cs'
import { en } from './en'

export type Lang = 'cs' | 'en'
export type { Messages }

export const LANGS: Lang[] = ['cs', 'en']
const MESSAGES: Record<Lang, Messages> = { cs, en }
const LOCALES: Record<Lang, string> = { cs: 'cs-CZ', en: 'en-GB' }
const LANG_KEY = 'lang'

/** The saved choice, else Czech for Czech and Slovak browsers and English for the rest. */
function initialLang(): Lang {
  try {
    const saved = loadStored(LANG_KEY)
    if (saved === 'cs' || saved === 'en') return saved
  } catch {
    // Storage blocked – fall back to the browser language.
  }
  const nav = typeof navigator === 'undefined' ? '' : (navigator.language ?? '')
  return !nav || /^(cs|sk)\b/i.test(nav) ? 'cs' : 'en'
}

export const useLang = create<{ lang: Lang }>()(() => ({ lang: initialLang() }))

export const setLang = (lang: Lang) => useLang.setState({ lang })

/** Texts in the given language. */
export const messagesFor = (lang: Lang): Messages => MESSAGES[lang]

/** Texts in the current language, for code outside components (model, actions). */
export const tr = (): Messages => MESSAGES[useLang.getState().lang]

/** Texts in the current language; the component re-renders when the language changes. */
export const useT = (): Messages => MESSAGES[useLang((s) => s.lang)]

/** Number locale of the current language. */
export const locale = () => LOCALES[useLang.getState().lang]

useLang.subscribe(({ lang }) => {
  try {
    saveStored(LANG_KEY, lang)
  } catch {
    // Storage blocked – the choice just isn't remembered.
  }
})

if (typeof document !== 'undefined') {
  document.documentElement.lang = useLang.getState().lang
  useLang.subscribe(({ lang }) => (document.documentElement.lang = lang))
}
