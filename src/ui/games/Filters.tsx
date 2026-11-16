import type { ReactNode } from 'react'
import { TIME_CLASSES, type Filters as FilterValues, type Site } from './model'

interface SegProps<T extends string> {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
}

function Seg<T extends string>({ label, value, options, onChange }: SegProps<T>) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

const TC_LABEL = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily' } as const

export interface FiltersProps {
  site: Site
  value: FilterValues
  onChange: (f: FilterValues) => void
  count?: ReactNode
}

export function Filters({ site, value, onChange, count }: FiltersProps) {
  const classes = TIME_CLASSES[site].includes(value.tc as never) || value.tc === 'all' ? TIME_CLASSES[site] : [...TIME_CLASSES[site], value.tc]
  return (
    <div className="filters">
      <div className="filter-segs">
        <Seg
          label="Time control"
          value={value.tc}
          options={[['all', 'All'], ...classes.map((t) => [t, TC_LABEL[t as keyof typeof TC_LABEL]] as const)]}
          onChange={(tc) => onChange({ ...value, tc })}
        />
        <Seg
          label="Result"
          value={value.r}
          options={[
            ['all', 'Any result'],
            ['win', 'Won'],
            ['loss', 'Lost'],
            ['draw', 'Drawn'],
          ]}
          onChange={(r) => onChange({ ...value, r })}
        />
        <Seg
          label="Colour"
          value={value.c}
          options={[
            ['all', 'Both colours'],
            ['white', 'White'],
            ['black', 'Black'],
          ]}
          onChange={(c) => onChange({ ...value, c })}
        />
      </div>
      {count && <span className="count">{count}</span>}
    </div>
  )
}
