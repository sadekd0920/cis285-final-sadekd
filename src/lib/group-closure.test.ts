import { TRPCError } from '@trpc/server'
import {
  assertGroupOpen,
  closureConflictError,
  GROUP_CLOSED_MESSAGE,
  isGroupClosed,
  toGroupClosedError,
} from './group-closure'

describe('isGroupClosed', () => {
  it('treats a group with no closedAt as open', () => {
    expect(isGroupClosed({ closedAt: null })).toBe(false)
    expect(isGroupClosed({})).toBe(false)
  })

  it('treats a group with a closedAt date as closed', () => {
    expect(isGroupClosed({ closedAt: new Date('2026-12-01T10:00:00Z') })).toBe(
      true,
    )
  })
})

describe('assertGroupOpen', () => {
  it('does nothing for an open group', () => {
    expect(() => assertGroupOpen({ closedAt: null })).not.toThrow()
  })

  it('throws a FORBIDDEN tRPC error for a closed group', () => {
    let error: unknown
    try {
      assertGroupOpen({ closedAt: new Date() })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(TRPCError)
    expect((error as TRPCError).code).toBe('FORBIDDEN')
    expect((error as TRPCError).message).toBe(GROUP_CLOSED_MESSAGE)
  })
})

describe('toGroupClosedError', () => {
  it('turns a GROUP_CLOSED database error into FORBIDDEN', () => {
    const error = toGroupClosedError(
      new Error('ERROR: GROUP_CLOSED: group g1 is closed'),
    )
    expect(error).toBeInstanceOf(TRPCError)
    expect((error as TRPCError).code).toBe('FORBIDDEN')
  })

  it('passes any other error through unchanged', () => {
    const original = new Error('connection refused')
    expect(toGroupClosedError(original)).toBe(original)
  })
})

describe('closureConflictError', () => {
  it('is NOT_FOUND when the group does not exist', () => {
    expect(closureConflictError(null, 'close').code).toBe('NOT_FOUND')
  })

  it('is CONFLICT when closing a closed group or reopening an open one', () => {
    const close = closureConflictError({ closedAt: new Date() }, 'close')
    const reopen = closureConflictError({ closedAt: null }, 'reopen')
    expect(close.code).toBe('CONFLICT')
    expect(close.message).toMatch(/already closed/)
    expect(reopen.code).toBe('CONFLICT')
    expect(reopen.message).toMatch(/already open/)
  })
})
