import { createElement, useEffect, useRef } from 'react'

export type PromoRole = 'q' | 'r' | 'b' | 'n'

const ROLES: { role: PromoRole; name: string; piece: string }[] = [
  { role: 'q', name: 'Queen', piece: 'queen' },
  { role: 'r', name: 'Rook', piece: 'rook' },
  { role: 'b', name: 'Bishop', piece: 'bishop' },
  { role: 'n', name: 'Knight', piece: 'knight' },
]

export interface PromotionPickerProps {
  /** destination square, e.g. 'a8' */
  dest: string
  color: 'white' | 'black'
  orientation: 'white' | 'black'
  onPick: (role: PromoRole) => void
  onCancel: () => void
}

/** Four pieces stacked over the promotion square's file, from the edge toward the centre. */
export function PromotionPicker({ dest, color, orientation, onPick, onCancel }: PromotionPickerProps) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    first.current?.focus()
  }, [])
  const file = dest.charCodeAt(0) - 97
  const col = orientation === 'white' ? file : 7 - file
  // The promotion rank is at the top when the promoting side sits at the bottom.
  const fromTop = color === orientation
  return (
    <div className="promo-veil" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className="promo cg-wrap"
        role="dialog"
        aria-modal="true"
        aria-label="Promote to"
        style={{ left: `${col * 12.5}%`, [fromTop ? 'top' : 'bottom']: 0 }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
      >
        {ROLES.map((r, i) => (
          <button key={r.role} ref={i === 0 ? first : undefined} type="button" aria-label={r.name} onClick={() => onPick(r.role)}>
            {createElement('piece', { className: `${r.piece} ${color}` })}
          </button>
        ))}
      </div>
    </div>
  )
}
