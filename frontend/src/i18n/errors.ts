import type { EngineError } from '../offline/engine'
import type { Messages } from './pt'

// Each value is checked against `Messages` by the compiler, so a typo or a removed key fails `tsc`.
const KEYS: Record<string, keyof Messages> = {
  INVALID_REQUEST: 'error.INVALID_REQUEST',
  INVALID_PLAYER_NAME: 'error.INVALID_PLAYER_NAME',
  INVALID_JOIN_CODE: 'error.INVALID_JOIN_CODE',
  UNAUTHORIZED: 'error.UNAUTHORIZED',
  UNKNOWN_PLAYER: 'error.UNKNOWN_PLAYER',
  NOT_HOST: 'error.NOT_HOST',
  UNKNOWN_GAME: 'error.UNKNOWN_GAME',
  NOT_FOUND: 'error.NOT_FOUND',
  STALE_TURN: 'error.STALE_TURN',
  CATEGORY_ALREADY_FILLED: 'error.CATEGORY_ALREADY_FILLED',
  NAME_TAKEN: 'error.NAME_TAKEN',
  GAME_FULL: 'error.GAME_FULL',
  GAME_ALREADY_STARTED: 'error.GAME_ALREADY_STARTED',
  GAME_NOT_STARTED: 'error.GAME_NOT_STARTED',
  GAME_FINISHED: 'error.GAME_FINISHED',
  GAME_NOT_FINISHED: 'error.GAME_NOT_FINISHED',
  GAME_CANCELLED: 'error.GAME_CANCELLED',
  NOTHING_TO_UNDO: 'error.NOTHING_TO_UNDO',
  PAYLOAD_TOO_LARGE: 'error.PAYLOAD_TOO_LARGE',
  INVALID_POINTS: 'error.INVALID_POINTS',
  EXTRA_YAMS_NOT_ALLOWED: 'error.EXTRA_YAMS_NOT_ALLOWED',
  INTERNAL_ERROR: 'error.INTERNAL_ERROR',
  NETWORK: 'error.NETWORK',
  CORRECTION_NOT_ALLOWED: 'error.CORRECTION_NOT_ALLOWED',
  STALE_PLAYERS: 'error.STALE_PLAYERS',
  PLAYER_NOT_REMOVABLE: 'error.PLAYER_NOT_REMOVABLE',
}

/** The message key for a backend error code (or `NETWORK`); unknown codes get a generic message. */
export function errorKey(code: string): keyof Messages {
  return Object.hasOwn(KEYS, code) ? (KEYS[code] ?? 'error.unknown') : 'error.unknown'
}

/** For a name field, which only the name errors can come from; anything else reads as an invalid name. */
export function nameErrorKey(error: EngineError): keyof Messages {
  return error === 'NAME_TAKEN' ? 'setup.nameTaken' : error === 'GAME_FULL' ? 'setup.tooMany' : 'setup.nameInvalid'
}
