const raw = import.meta.glob('../../../tests/fixtures/pgn/*.pgn', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** Text of tests/fixtures/pgn/<name>.pgn. */
export function fixture(name: string): string {
  const hit = Object.entries(raw).find(([p]) => p.endsWith(`/${name}.pgn`))
  if (!hit) throw new Error(`missing fixture: ${name}`)
  return hit[1]
}
