const PREFIX = 'kerfmate:'
/** The app was called Cabinet Creator before; what it saved then is still read. */
const LEGACY_PREFIX = 'cabinet-creator:'

/** A value the app saved in the browser; throws when storage is blocked. */
export function loadStored(name: string): string | null {
  return localStorage.getItem(PREFIX + name) ?? localStorage.getItem(LEGACY_PREFIX + name)
}

export function saveStored(name: string, value: string): void {
  localStorage.setItem(PREFIX + name, value)
}
