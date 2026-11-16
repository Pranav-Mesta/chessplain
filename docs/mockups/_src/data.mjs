// Opera Game, Paris 1858. Grades and evals are illustrative mockup data.
export const MOVES = [
  // [white SAN, white grade, black SAN, black grade]
  ['e4', 'book', 'e5', 'book'],
  ['Nf3', 'book', 'd6', 'book'],
  ['d4', 'book', 'Bg4', 'book'],
  ['dxe5', 'best', 'Bxf3', 'inaccuracy'],
  ['Qxf3', 'best', 'dxe5', 'best'],
  ['Bc4', 'excellent', 'Nf6', 'mistake'],
  ['Qb3', 'best', 'Qe7', 'great'],
  ['Nc3', 'inaccuracy', 'c6', 'miss'],
  ['Bg5', 'best', 'b5', 'blunder'],
  ['Nxb5', 'brilliant', 'cxb5', 'good'],
  ['Bxb5+', 'best', 'Nbd7', 'best'],
  ['O-O-O', 'great', 'Rd8', 'best'],
  ['Rxd7', 'brilliant', 'Rxd7', 'best'],
  ['Rd1', 'best', 'Qe6', 'excellent'],
  ['Bxd7+', 'best', 'Nxd7', 'best'],
  ['Qb8+', 'brilliant', 'Nxb8', 'best'],
  ['Rd8#', 'best', null, null],
]

// White-POV centipawns after each ply; index 0 = start. 'M' values = mate for White.
export const EVALS = [
  20, 30, 30, 30, 60, 60, 100, 100, 160, 160, 160, 150, 340, 340, 340, 220, 240, 240, 620, 620, 640,
  640, 640, 680, 680, 700, 700, 700, 740, 740, 'M2', 'M1', 'M1', 'M0',
]

export const CURRENT_PLY = 29 // after 15.Bxd7+

export const GRADES = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder', 'miss',
]

export const GRADE_NAME = {
  brilliant: 'Brilliant', great: 'Great', best: 'Best', excellent: 'Excellent', good: 'Good',
  book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder', miss: 'Miss',
}

// Position after 15.Bxd7+ (rank 8 to rank 1). Upper = White.
export const POSITION = [
  '....kb.r',
  'p..B.ppp',
  '....qn..',
  '....p.B.',
  '....P...',
  '.Q......',
  'PPP..PPP',
  '..KR....',
]

export const counts = () => {
  const c = { white: {}, black: {} }
  for (const g of GRADES) { c.white[g] = 0; c.black[g] = 0 }
  for (const [, wg, , bg] of MOVES) { if (wg) c.white[wg]++; if (bg) c.black[bg]++ }
  return c
}

export const winPct = (cp) => {
  if (typeof cp === 'string') return 100
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export const GAMES = [
  // result for northfile: 1 / 0 / ½ ; colour of northfile
  { r: '1', c: 'w', opp: 'kestrel_9', oppR: 1902, me: 1874, open: 'Sicilian Defense, Najdorf', tc: '3+0', moves: 41, date: 'Nov 16' },
  { r: '0', c: 'b', opp: 'mateinbothways', oppR: 1931, me: 1866, open: 'Italian Game, Giuoco Pianissimo', tc: '3+0', moves: 37, date: 'Nov 16' },
  { r: '1', c: 'b', opp: 'rookandroll', oppR: 1849, me: 1874, open: "Queen's Gambit Declined", tc: '3+0', moves: 52, date: 'Nov 15' },
  { r: '½', c: 'w', opp: 'pawnstorm77', oppR: 1880, me: 1866, open: 'Caro-Kann Defense, Advance', tc: '10+0', moves: 64, date: 'Nov 15' },
  { r: '1', c: 'w', opp: 'el_alfil', oppR: 1795, me: 1862, open: 'London System', tc: '3+0', moves: 29, date: 'Nov 14' },
  { r: '0', c: 'w', opp: 'zugzwangster', oppR: 1955, me: 1870, open: 'French Defense, Winawer', tc: '3+0', moves: 46, date: 'Nov 14' },
  { r: '1', c: 'b', opp: 'quietmoves', oppR: 1838, me: 1862, open: "King's Indian Defense", tc: '10+0', moves: 58, date: 'Nov 12' },
  { r: '1', c: 'w', opp: 'fianchettoed', oppR: 1820, me: 1855, open: 'Ruy Lopez, Berlin', tc: '3+0', moves: 33, date: 'Nov 11' },
  { r: '0', c: 'b', opp: 'nimzo_now', oppR: 1890, me: 1861, open: 'Nimzo-Indian Defense', tc: '1+0', moves: 44, date: 'Nov 10' },
  { r: '1', c: 'w', opp: 'opposition', oppR: 1801, me: 1853, open: 'Scotch Game', tc: '3+0', moves: 27, date: 'Nov 9' },
  { r: '½', c: 'b', opp: 'twobishops', oppR: 1872, me: 1857, open: 'Slav Defense', tc: '10+0', moves: 71, date: 'Nov 8' },
  { r: '1', c: 'b', opp: 'h_file_hero', oppR: 1814, me: 1850, open: 'Scandinavian Defense', tc: '3+0', moves: 38, date: 'Nov 6' },
]
export const GAMES_OCT = [
  { r: '0', c: 'w', opp: 'castlelong', oppR: 1907, me: 1858, open: 'Pirc Defense', tc: '3+0', moves: 49, date: 'Oct 31' },
  { r: '1', c: 'b', opp: 'gambiteer', oppR: 1833, me: 1849, open: "King's Gambit Accepted", tc: '3+0', moves: 31, date: 'Oct 30' },
  { r: '1', c: 'w', opp: 'endgame_ed', oppR: 1826, me: 1843, open: 'English Opening', tc: '10+0', moves: 62, date: 'Oct 29' },
]
