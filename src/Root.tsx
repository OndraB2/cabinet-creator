import { Suspense, lazy, useState } from 'react'
import { MobileLanding } from './components/MobileLanding'

// Loaded only when shown, so a phone on the landing page doesn't download the 3D editor.
const App = lazy(() => import('./App'))

/** Phones (also turned sideways) and small touch tablets: the editor needs a mouse and a wide screen. */
const PHONE = '(pointer: coarse) and (max-width: 1024px), (max-width: 600px)'
const isPhone = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches

/** The editor, or on a phone the landing page first. */
export function Root() {
  const [landing, setLanding] = useState(isPhone)
  if (landing) return <MobileLanding onOpen={() => setLanding(false)} />
  return (
    <Suspense>
      <App />
    </Suspense>
  )
}
