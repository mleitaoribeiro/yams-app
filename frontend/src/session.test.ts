import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearSession,
  codeFromUrl,
  isLocalhost,
  loadSession,
  normalizeCodeInput,
  saveSession,
  shareLink,
} from './session'

beforeEach(() => {
  localStorage.clear()
})

describe('session storage', () => {
  const s = { gameId: 'g1', playerId: 'p1', playerToken: 't1' }

  it('round-trips a saved session', () => {
    saveSession(s)
    expect(loadSession()).toEqual(s)
  })
  it('returns null when nothing is stored', () => {
    expect(loadSession()).toBeNull()
  })
  it('returns null for bad JSON', () => {
    localStorage.setItem('yams.session', '{')
    expect(loadSession()).toBeNull()
  })
  it('returns null when a field is missing or not a string', () => {
    localStorage.setItem('yams.session', JSON.stringify({ gameId: 'g', playerId: 'p' }))
    expect(loadSession()).toBeNull()
    localStorage.setItem('yams.session', JSON.stringify({ gameId: 'g', playerId: 'p', playerToken: 3 }))
    expect(loadSession()).toBeNull()
    localStorage.setItem('yams.session', 'null')
    expect(loadSession()).toBeNull()
  })
  it('clears the session', () => {
    saveSession(s)
    clearSession()
    expect(loadSession()).toBeNull()
  })
})

describe('join codes', () => {
  it('reads and normalises the codigo parameter', () => {
    expect(codeFromUrl('?codigo=k7q2mx')).toBe('K7Q2MX')
  })
  it('rejects codes that are not 6 valid chars', () => {
    expect(codeFromUrl('?codigo=K7Q')).toBeNull()
    expect(codeFromUrl('?codigo=K7Q2M0')).toBeNull()
    expect(codeFromUrl('')).toBeNull()
  })
  it('filters typed input to the alphabet, max 6', () => {
    expect(normalizeCodeInput('k0o1i-7q2mxz')).toBe('K7Q2MX')
  })
  it('builds the share link', () => {
    expect(shareLink('https://y.onrender.com', 'K7Q2MX')).toBe('https://y.onrender.com/?codigo=K7Q2MX')
  })
})

describe('isLocalhost', () => {
  it('recognises local hosts only', () => {
    expect(isLocalhost('localhost')).toBe(true)
    expect(isLocalhost('127.0.0.1')).toBe(true)
    expect(isLocalhost('::1')).toBe(true)
    expect(isLocalhost('y.onrender.com')).toBe(false)
  })
})
