import { useState } from 'react'
import { Check, Send } from 'lucide-react'
import { useT } from '../i18n'
import { LangSwitch } from './LangSwitch'
import { ic } from './ui'

/**
 * What a visitor from the Instagram reel sees on a phone: the reel, what the app does, and a way to send
 * the link to their computer – the native share sheet, else the clipboard, else the address to copy by hand
 * (in-app browsers often have neither).
 */
export function MobileLanding({ onOpen }: { onOpen: () => void }) {
  const { mobile: t } = useT()
  const [sent, setSent] = useState<'copied' | 'failed' | null>(null)
  const url = location.origin

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Kerfmate', text: t.shareText, url })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setSent('copied')
    } catch {
      setSent('failed')
    }
  }

  return (
    <main className="landing">
      <header className="landing__top">
        <img className="logo" src="/favicon.svg" alt="" />
        <span className="landing__name">
          Kerf<em>mate</em>
        </span>
        <LangSwitch />
      </header>

      <h1 className="landing__tagline">{t.tagline}</h1>

      <p className="landing__desktop">{t.desktop}</p>
      <button className="primary landing__share" onClick={share}>
        {sent === 'copied' ? <Check {...ic} size={18} /> : <Send {...ic} size={18} />}
        {t.share}
      </button>
      {sent === 'copied' && (
        <p className="landing__note" role="status">
          {t.copied}
        </p>
      )}
      {sent === 'failed' && (
        <p className="landing__note" role="status">
          {t.copyFailed} <span className="landing__url">{url}</span>
        </p>
      )}

      <video
        className="landing__video"
        src="/reel.mp4"
        poster="/reel.jpg"
        autoPlay
        muted
        loop
        playsInline
        aria-label={t.video}
      />

      <ol className="landing__points">
        {t.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>

      <button className="landing__open" onClick={onOpen}>
        {t.open}
      </button>
    </main>
  )
}
