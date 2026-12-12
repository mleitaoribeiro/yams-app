import type { Messages } from './pt'

const CODES: ReadonlySet<string> = new Set([
  'INVALID_REQUEST', 'INVALID_PLAYER_NAME', 'INVALID_JOIN_CODE', 'UNAUTHORIZED', 'UNKNOWN_PLAYER',
  'NOT_HOST', 'UNKNOWN_GAME', 'NOT_FOUND', 'STALE_TURN', 'CATEGORY_ALREADY_FILLED', 'NAME_TAKEN',
  'GAME_FULL', 'GAME_ALREADY_STARTED', 'GAME_NOT_STARTED', 'GAME_FINISHED', 'GAME_NOT_FINISHED',
  'NOTHING_TO_UNDO', 'PAYLOAD_TOO_LARGE', 'INVALID_POINTS', 'EXTRA_YAMS_NOT_ALLOWED',
  'INTERNAL_ERROR', 'NETWORK',
])

/** The message key for a backend error code (or `NETWORK`); unknown codes get a generic message. */
export function errorKey(code: string): keyof Messages {
  return CODES.has(code) ? (`error.${code}` as keyof Messages) : 'error.unknown'
}
