import type { ReactNode } from 'react'
import { Icon } from '../icons/Icon'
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

/** The same choice as a native dropdown: phones, where three button rows would scroll sideways. */
function Pick<T extends string>({ label, value, options, onChange }: SegProps<T>) {
  return (
    <label className="pick">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      <Icon name="next" size={16} className="pick-arrow" />
    </label>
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
  const tcs = classes.map((t) => [t, TC_LABEL[t as keyof typeof TC_LABEL]] as const)
  const results = [
    ['all', 'Any result'],
    ['win', 'Won'],
    ['loss', 'Lost'],
    ['draw', 'Drawn'],
  ] as const
  const colours = [
    ['all', 'Both colours'],
    ['white', 'White'],
    ['black', 'Black'],
  ] as const
  const setTc = (tc: FilterValues['tc']) => onChange({ ...value, tc })
  const setR = (r: FilterValues['r']) => onChange({ ...value, r })
  const setC = (c: FilterValues['c']) => onChange({ ...value, c })
  return (
    <div className="filters">
      <div className="filter-segs">
        <Seg label="Time control" value={value.tc} options={[['all', 'All'], ...tcs]} onChange={setTc} />
        <Seg label="Result" value={value.r} options={results} onChange={setR} />
        <Seg label="Colour" value={value.c} options={colours} onChange={setC} />
      </div>
      <div className="filter-picks">
        <Pick label="Time control" value={value.tc} options={[['all', 'All games'], ...tcs]} onChange={setTc} />
        <Pick label="Result" value={value.r} options={results} onChange={setR} />
        <Pick label="Colour" value={value.c} options={[['all', 'Any colour'], ...colours.slice(1)]} onChange={setC} />
      </div>
      {count && <span className="count">{count}</span>}
    </div>
  )
}
