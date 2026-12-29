import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { cancelledView, finishedView, inProgressView, movesUpTo, resultWithTie } from '../test/fixtures'
import { initialOnlineState, onlineReducer } from './onlineReducer'

const session = { gameId: 'g-1', playerId: 'p-ana', playerToken: 'tok' }

describe('onlineReducer', () => {
  it('view replaces the view; only a settling view clears pending', () => {
    const pending = onlineReducer(initialOnlineState(session), { type: 'pending' })
    expect(pending.pending).toBe(true)
    const pushed = onlineReducer(pending, { type: 'view', view: inProgressView() })
    expect(pushed.view?.status).toBe('IN_PROGRESS')
    expect(pushed.pending).toBe(true)
    const settled = onlineReducer(pending, { type: 'view', view: inProgressView(), settles: true })
    expect(settled.pending).toBe(false)
  })

  const finishedAt = (latest: number) => ({ ...finishedView(), moves: movesUpTo(latest) })
  const holding = (latest: number) => {
    const s = onlineReducer(initialOnlineState(session), { type: 'view', view: finishedAt(latest) })
    return onlineReducer(s, { type: 'result', result: resultWithTie(), latest })
  }

  it('remembers which move the result belongs to, 0 when there is none', () => {
    expect(holding(5).resultFor).toBe(5)
    let s = onlineReducer(initialOnlineState(session), { type: 'view', view: finishedView() })
    s = onlineReducer(s, { type: 'result', result: resultWithTie(), latest: 0 })
    expect(s.resultFor).toBe(0)
    expect(s.result).not.toBeNull()
  })

  it('keeps the old result when the finished game changes', () => {
    const s = onlineReducer(holding(5), { type: 'view', view: finishedAt(6) })
    expect(s.result).toEqual(resultWithTie())
    expect(s.resultFor).toBe(5)
  })

  it('ignores a result that belongs to an older state', () => {
    const s = onlineReducer(holding(5), { type: 'view', view: finishedAt(6) })
    const late = { ...resultWithTie(), standings: [] }
    expect(onlineReducer(s, { type: 'result', result: late, latest: 4 })).toBe(s)
  })

  it('drops a stored result when the view is no longer finished', () => {
    const s = onlineReducer(holding(5), { type: 'view', view: inProgressView() })
    expect(s.result).toBeNull()
    expect(s.resultFor).toBeNull()
  })

  it('keeps the result while the view stays finished', () => {
    const s = onlineReducer(holding(5), { type: 'view', view: finishedAt(5) })
    expect(s.result).not.toBeNull()
  })

  it('failed INVALID_POINTS carries category and value', () => {
    const error = new ApiError('INVALID_POINTS', 400, { category: 'FULL_HOUSE', value: 7 })
    const s = onlineReducer(initialOnlineState(session), { type: 'failed', error })
    expect(s.error).toEqual({ key: 'error.INVALID_POINTS', params: { category: 'FULL_HOUSE', value: 7 } })
    expect(s.pending).toBe(false)
  })

  it('gone clears session and view', () => {
    const s0 = onlineReducer(initialOnlineState(session), { type: 'view', view: inProgressView() })
    const s = onlineReducer(s0, { type: 'gone' })
    expect(s.session).toBeNull()
    expect(s.view).toBeNull()
    expect(s.gone).toBe(true)
  })

  it('a cancelled view by someone else forgets the session and remembers the host cancelled', () => {
    const s0 = onlineReducer(initialOnlineState({ ...session, playerId: 'p-bruno' }), {
      type: 'view',
      view: inProgressView(),
    })
    const s = onlineReducer(s0, { type: 'view', view: cancelledView() })
    expect(s).toEqual({ ...initialOnlineState(null), cancelled: 'host' })
  })

  it('a cancelled view on the host phone is remembered as its own cancel', () => {
    const s = onlineReducer(initialOnlineState(session), { type: 'view', view: cancelledView(), settles: true })
    expect(s).toEqual({ ...initialOnlineState(null), cancelled: 'own' })
  })

  it('a cancelled view of another game than the stored one is ignored', () => {
    const s0 = initialOnlineState({ ...session, gameId: 'g-2' })
    expect(onlineReducer(s0, { type: 'view', view: cancelledView() })).toEqual(s0)
  })

  it('a view of another game than the stored one is ignored', () => {
    const s0 = { ...initialOnlineState({ ...session, gameId: 'g-2' }), pending: true }
    expect(onlineReducer(s0, { type: 'view', view: inProgressView(), settles: true })).toBe(s0)
    expect(onlineReducer(initialOnlineState(null), { type: 'view', view: inProgressView() }).view).toBeNull()
  })

  it('a cancelled view without a session is ignored', () => {
    const s = onlineReducer(initialOnlineState(null), { type: 'view', view: cancelledView() })
    expect(s).toEqual(initialOnlineState(null))
  })

  it('joining a new game forgets that the last one was cancelled', () => {
    const cancelled = onlineReducer(initialOnlineState(session), { type: 'view', view: cancelledView() })
    expect(onlineReducer(cancelled, { type: 'joined', session }).cancelled).toBeNull()
  })

  it('exit keeps the session, marked left, and drops the view and result', () => {
    let s = onlineReducer(initialOnlineState(session), { type: 'view', view: finishedView() })
    s = onlineReducer(s, { type: 'result', result: resultWithTie(), latest: 0 })
    const left = { ...session, joinCode: 'K7Q2MX', left: true }
    s = onlineReducer(s, { type: 'exit', session: left })
    expect(s).toEqual(initialOnlineState(left))
  })

  it('resume starts the stored game again, no longer left', () => {
    const left = { ...session, joinCode: 'K7Q2MX', left: true }
    const s = onlineReducer(initialOnlineState(left), { type: 'resume', session })
    expect(s).toEqual(initialOnlineState(session))
  })

  it('leave resets without gone', () => {
    const s = onlineReducer(initialOnlineState(session), { type: 'leave' })
    expect(s).toEqual(initialOnlineState(null))
  })
})
