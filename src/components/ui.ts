/** Shared props for lucide icons, so library and joinery icons have one size and stroke. */
export const ic = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const

/** Tooltip text: the name with its shortcut, then what it does. */
export const tip = (label: string, key?: string, detail?: string) =>
  [key ? `${label.replace(/…$/, '')} (${key})` : label.replace(/…$/, ''), detail].filter(Boolean).join('\n')
