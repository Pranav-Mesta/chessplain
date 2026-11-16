import { memo } from 'react'
import { Link } from 'react-router'
import type { GameSummary } from '../../core/data/types'
import { Icon } from '../icons/Icon'
import { gameFacts, isSupported, perspective, reviewPath, shortDate, variantName, type Outcome } from './model'

const RES: Record<Outcome, { glyph: string; cls: string; word: string }> = {
  win: { glyph: '1', cls: 'w', word: 'Won' },
  loss: { glyph: '0', cls: 'l', word: 'Lost' },
  draw: { glyph: '½', cls: 'd', word: 'Drawn' },
}

export const GameRow = memo(function GameRow({ game, username }: { game: GameSummary; username: string }) {
  const p = perspective(game, username)
  const facts = gameFacts(game)
  const res = p.outcome ? RES[p.outcome] : { glyph: '–', cls: 'd', word: 'Unfinished' }
  const supported = isSupported(game)
  const disabled = !supported || !game.hasMoves
  const opening = !supported
    ? `${variantName(game.variant)} · Not supported`
    : !game.hasMoves
      ? 'No moves'
      : (game.opening ?? '')
  const date = shortDate(game.endTime)
  const oppColour = p.colour === 'white' ? 'black' : 'white'
  const sub = [opening, facts.time, game.hasMoves && supported ? `${facts.moves} moves` : ''].filter(Boolean).join(' · ')

  const cells = (
    <>
      <span className={`res ${res.cls}`} data-result={p.outcome ?? 'none'}>
        <span aria-hidden="true">{res.glyph}</span>
        <span className="visually-hidden">{res.word} </span>
      </span>
      <span className="opp">
        <span className={`pdot ${oppColour} only-d`} aria-hidden="true" />
        <span className="name">{p.opponent.name}</span>
        {p.opponent.rating !== undefined && <span className="r">{p.opponent.rating}</span>}
      </span>
      <span className="me only-d">{p.me.rating ?? '–'}</span>
      <span className="open only-d">{opening}</span>
      <span className="num only-d" data-tc>
        {facts.time}
      </span>
      <span className="num only-d">{game.hasMoves && supported ? facts.moves : ''}</span>
      <span className="dt">{date}</span>
      <span className="go only-d" aria-hidden="true">
        {!disabled && <Icon name="next" size={18} />}
      </span>
      <span className="sub only-m">{sub}</span>
    </>
  )

  if (disabled) {
    return (
      <div className="tr off" data-row aria-disabled="true">
        {cells}
      </div>
    )
  }
  return (
    <Link className="tr" data-row to={reviewPath(game, username)} state={{ username }}>
      {cells}
    </Link>
  )
})
