/* One 20px grid, 1.75 stroke, round caps. Same drawings as the mockups (docs/mockups/_src/parts.mjs). */
const PATHS = {
  back: <path d="M11.5 5l-5 5 5 5" />,
  /* the board with its best-move arrow */
  analysis: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="2.5" />
      <path d="M7 13l5.5-5.5M8.5 7.25h4.25v4.25" />
    </>
  ),
  /* the eval graph over its baseline */
  review: <path d="M3 13.5l3.5-4 3 2.5L17 4.5M3 16.5h14" />,
  menu: <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />,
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
  first: <path d="M5 4v12M15 5l-6 5 6 5" />,
  prev: <path d="M12.5 5l-5 5 5 5" />,
  last: <path d="M15 4v12M5 5l6 5-6 5" />,
  flip: <path d="M6 3v13M3 13l3 3 3-3M14 17V4M11 7l3-3 3 3" />,
  sound: (
    <>
      <path d="M4 8h3l4-3.5v11L7 12H4z" />
      <path d="M14 7.5a3.5 3.5 0 010 5" />
    </>
  ),
  mute: (
    <>
      <path d="M4 8h3l4-3.5v11L7 12H4z" />
      <path d="M14 8l4 4M18 8l-4 4" />
    </>
  ),
  link: (
    <>
      <path d="M8.5 11.5a3 3 0 004.2 0l2.8-2.8a3 3 0 00-4.2-4.2l-.9.9" />
      <path d="M11.5 8.5a3 3 0 00-4.2 0l-2.8 2.8a3 3 0 004.2 4.2l.9-.9" />
    </>
  ),
  share: <path d="M10 3v9M6.5 6.5L10 3l3.5 3.5M4.5 11v5h11v-5" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  check: <path d="M4.5 10.5l3.5 3.5 7.5-8" />,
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
