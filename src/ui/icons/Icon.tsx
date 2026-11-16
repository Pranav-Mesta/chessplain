/* One 20px grid, 1.75 stroke, round caps. Same drawings as the mockups (docs/mockups/_src/parts.mjs). */
const PATHS = {
  back: <path d="M11.5 5l-5 5 5 5" />,
  next: <path d="M7.5 5l5 5-5 5" />,
  arrow: <path d="M4 10h12M11 5l5 5-5 5" />,
  search: (
    <>
      <circle cx="9" cy="9" r="5.25" />
      <path d="M13 13l3.5 3.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1 1M14.3 14.3l1 1M4.7 15.3l1-1M14.3 5.7l1-1" />
    </>
  ),
  moon: <path d="M15.5 12.2A6 6 0 017.8 4.5a6 6 0 107.7 7.7z" />,
  ext: <path d="M8 4H4.5v11.5H16V12M11 4h5v5M16 4l-7 7" />,
  retry: <path d="M16 10a6 6 0 11-1.8-4.3M16 3.5v3.5h-3.5" />,
  alert: (
    <>
      <path d="M10 3l7.5 13h-15z" />
      <path d="M10 8.5v3.5M10 14.2v.1" />
    </>
  ),
  pgn: (
    <>
      <path d="M5 3h7l3 3v11H5z" />
      <path d="M8 9h4.5M8 12h4.5" />
    </>
  ),
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `ic ${className}` : 'ic'}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}

/** Four squares, one lifted. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="20" height="20" rx="3" fill="currentColor" opacity=".18" />
      <rect x="1" y="1" width="10" height="10" rx="3" fill="currentColor" />
      <rect x="11" y="11" width="10" height="10" rx="3" fill="currentColor" />
    </svg>
  )
}
