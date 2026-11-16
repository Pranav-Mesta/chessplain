export interface Player {
  name: string
  rating?: number
}

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*'

export interface GameSummary {
  site: 'chesscom' | 'lichess'
  id: string
  url: string
  white: Player
  black: Player
  result: GameResult
  timeClass: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily'
  /** 'standard', or the site variant key such as 'chess960'. */
  variant: 'standard' | (string & {})
  /** Milliseconds since epoch. */
  endTime: number
  opening?: string
  hasMoves: boolean
  pgn: string
}

export type Detected =
  | { kind: 'username'; value: string }
  | { kind: 'lichessGame'; id: string }
  | { kind: 'chesscomGame'; id: string }
  | { kind: 'pgn'; text: string }
  | { kind: 'empty' }

export type DataErrorCode = 'not_found' | 'rate_limited' | 'network' | 'unsupported'

export class DataError extends Error {
  readonly code: DataErrorCode
  readonly retryAfter?: number
  constructor(code: DataErrorCode, retryAfter?: number) {
    super(code)
    this.name = 'DataError'
    this.code = code
    if (retryAfter !== undefined) this.retryAfter = retryAfter
  }
}
