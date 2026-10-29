import { Component, type ReactNode } from 'react'
import { useT } from '../i18n'

function NoView({ onRetry }: { onRetry: () => void }) {
  const t = useT().view
  return (
    <div className="viewport-error">
      <p>
        <strong>{t.noWebgl}</strong>
      </p>
      <p className="hint">{t.noWebglHint}</p>
      <button onClick={onRetry}>{t.retry}</button>
    </div>
  )
}

/**
 * Keeps the rest of the app working when a 3D view fails – typically a browser without
 * WebGL (hardware acceleration off or the GPU blocked). Shows `fallback`, else a message.
 */
export class ViewportBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return this.props.fallback ?? <NoView onRetry={() => this.setState({ failed: false })} />
  }
}
