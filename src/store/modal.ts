import { tr } from '../i18n'

/** Whether the open dialog holds settings that closing it would throw away. */
let dirty = false

export const setModalDirty = (value: boolean) => {
  dirty = value
}

/** True when the open dialog may close: nothing typed into it yet, or the user agrees to discard it. */
export function confirmDiscard() {
  return !dirty || confirm(tr().common.discardChanges)
}
