import { DataError } from './types'

let fetchImpl: typeof fetch | undefined

/** Inject a fetch (tests); undefined restores globalThis.fetch. */
export function setFetch(f: typeof fetch | undefined): void {
  fetchImpl = f
}

export const USERNAME_RE = /^[a-z0-9_-]{2,30}$/

export function normaliseUsername(raw: string): string {
  const u = raw.trim().toLowerCase()
  if (!USERNAME_RE.test(u)) throw new DataError('not_found')
  return u
}

/** GET a URL as text; failures map to DataError. */
export async function getText(url: string, accept: string): Promise<string> {
  let res: Response
  try {
    res = await (fetchImpl ?? globalThis.fetch)(url, { headers: { Accept: accept } })
  } catch {
    throw new DataError('network')
  }
  if (res.status === 404 || res.status === 410) throw new DataError('not_found')
  if (res.status === 429) {
    const ra = Number.parseInt(res.headers.get('Retry-After') ?? '', 10)
    throw new DataError('rate_limited', Number.isFinite(ra) && ra > 0 ? ra : 60)
  }
  if (!res.ok) throw new DataError('network')
  try {
    return await res.text()
  } catch {
    throw new DataError('network')
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const text = await getText(url, 'application/json')
  try {
    return JSON.parse(text) as T
  } catch {
    throw new DataError('network')
  }
}
