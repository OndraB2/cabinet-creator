import { useUiStore } from './uiStore'

/** Show an action's error, or select the panels it created. */
export function handleResult(r: string | { ids: string[] }) {
  const ui = useUiStore.getState()
  if (typeof r === 'string') ui.notify(r)
  else if (r.ids.length) ui.setSelection(r.ids)
  return typeof r !== 'string'
}
