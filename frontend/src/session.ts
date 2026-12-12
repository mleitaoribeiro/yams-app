/** A joined online game, remembered across reloads. */
export interface Session {
  gameId: string
  playerId: string
  playerToken: string
}

const KEY = 'yams.session'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return null
    const { gameId, playerId, playerToken } = v as Record<string, unknown>
    if (typeof gameId !== 'string' || typeof playerId !== 'string' || typeof playerToken !== 'string') {
      return null
    }
    return { gameId, playerId, playerToken }
  } catch {
    return null
  }
}

export function saveSession(s: Session): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Storage blocked or full: the game still works, it just won't survive a reload.
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Storage blocked: nothing to clear.
  }
}

/** Upper-cases, drops characters outside the join-code alphabet, keeps at most 6. */
export function normalizeCodeInput(raw: string): string {
  return [...raw.toUpperCase()]
    .filter((c) => CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, CODE_LENGTH)
}

/** The join code from `?codigo=`, only when it is exactly a valid 6-character code. */
export function codeFromUrl(search: string): string | null {
  const raw = new URLSearchParams(search).get('codigo')
  if (raw === null) return null
  const upper = raw.toUpperCase()
  return upper.length === CODE_LENGTH && normalizeCodeInput(upper) === upper ? upper : null
}

export function shareLink(origin: string, code: string): string {
  return `${origin}/?codigo=${code}`
}

export function isLocalhost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
}
