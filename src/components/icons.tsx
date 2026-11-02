import type { ReactNode } from 'react'

function Pict({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

/** The carcass behind the part an icon is about, drawn faint. */
const Ghost = () => <rect x="4" y="3" width="16" height="18" rx="0.5" opacity="0.4" />

/* Joinery pictograms: a cabinet seen from the front, the part in question drawn solid. */

export const SideIcon = () => (
  <Pict>
    <Ghost />
    <rect x="4" y="3" width="3.5" height="18" fill="currentColor" />
  </Pict>
)

export const HorizontalIcon = () => (
  <Pict>
    <Ghost />
    <rect x="4" y="17.5" width="16" height="3.5" fill="currentColor" />
  </Pict>
)

export const FrontalIcon = () => (
  <Pict>
    <rect x="4" y="3" width="16" height="18" rx="0.5" fill="currentColor" fillOpacity="0.3" />
  </Pict>
)

export const CarcassIcon = () => (
  <Pict>
    <rect x="4" y="3" width="16" height="18" rx="0.5" />
    <path d="M7.5 6.5h9v11h-9z" />
  </Pict>
)

export const ShelfIcon = () => (
  <Pict>
    <Ghost />
    <rect x="6" y="10.75" width="12" height="2.5" fill="currentColor" />
  </Pict>
)

export const PartitionIcon = () => (
  <Pict>
    <Ghost />
    <rect x="10.75" y="5" width="2.5" height="14" fill="currentColor" />
  </Pict>
)

export const DrawersIcon = () => (
  <Pict>
    <Ghost />
    <rect x="6" y="5" width="12" height="4" />
    <rect x="6" y="10" width="12" height="4" />
    <rect x="6" y="15" width="12" height="4" />
    <path d="M10.5 7h3M10.5 12h3M10.5 17h3" />
  </Pict>
)

export const DoorsIcon = () => (
  <Pict>
    <Ghost />
    <rect x="6" y="5" width="12" height="14" />
    <path d="M15 11v2" />
  </Pict>
)
