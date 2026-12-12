import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  it('writes under the raw key yams.session', () => {
    saveSession(s)
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual(s)
  })
  it('does not throw when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const rm = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadSession()).toBeNull()
    expect(() => saveSession(s)).not.toThrow()
    expect(() => clearSession()).not.toThrow()
    spy.mockRestore()
    set.mockRestore()
    rm.mockRestore()
  })
  it('round-trips a session that was left, with the code to show on Home', () => {
    const left = { ...s, joinCode: 'K7Q2MX', left: true }
    saveSession(left)
    expect(loadSession()).toEqual(left)
  })
  it('keeps a left session without a join code, and ignores a left that is not true', () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...s, left: true }))
    expect(loadSession()).toEqual({ ...s, left: true })
    localStorage.setItem('yams.session', JSON.stringify({ ...s, joinCode: 'K7Q2MX', left: 'yes' }))
    expect(loadSession()).toEqual({ ...s, joinCode: 'K7Q2MX' })
    localStorage.setItem('yams.session', JSON.stringify({ ...s, joinCode: 7, left: true }))
    expect(loadSession()).toEqual({ ...s, left: true })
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
    expect(codeFromUrl('?codigo=K7Q2MXA')).toBeNull()
    expect(codeFromUrl('?codigo=')).toBeNull()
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
    expect(isLocalhost('[::1]')).toBe(true)
    expect(isLocalhost('y.onrender.com')).toBe(false)
  })
})
