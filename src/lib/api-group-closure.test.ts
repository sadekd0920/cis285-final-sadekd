import {
  closeGroup,
  createExpense,
  deleteExpense,
  reopenGroup,
  updateExpense,
} from './api'
import { prisma } from './prisma'
import { ExpenseFormValues } from './schemas'

// Server-side behaviour of F1 "Close a group": every expense write path checks
// the group first, and close/reopen are conditional updates.
jest.mock('./prisma', () => ({
  prisma: {
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    group: { findUnique: jest.fn(), updateMany: jest.fn() },
  },
}))

// nanoid is ESM-only, so (as in api.test.ts) the id generator is mocked.
let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

const mocked = prisma as unknown as {
  activity: { create: jest.Mock }
  expense: Record<'create' | 'update' | 'delete' | 'findUnique', jest.Mock>
  group: { findUnique: jest.Mock; updateMany: jest.Mock }
}

const participants = [{ id: 'p1' }, { id: 'p2' }]
const closedGroup = {
  id: 'g1',
  closedAt: new Date('2026-12-01T10:00:00Z'),
  participants,
}
const openGroup = { ...closedGroup, closedAt: null }

const formValues = {
  expenseDate: new Date('2026-11-30'),
  title: 'Dinner',
  category: 0,
  amount: 3000,
  paidBy: 'p1',
  paidFor: [
    { participant: 'p1', shares: 1 },
    { participant: 'p2', shares: 1 },
  ],
  splitMode: 'EVENLY',
  saveDefaultSplittingOptions: false,
  isReimbursement: false,
  documents: [],
  recurrenceRule: 'NONE',
} as unknown as ExpenseFormValues

beforeEach(() => jest.clearAllMocks())

describe('expense writes on a closed group', () => {
  beforeEach(() => mocked.group.findUnique.mockResolvedValue(closedGroup))

  it('rejects creating an expense with FORBIDDEN and writes nothing', async () => {
    await expect(createExpense(formValues, 'g1')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(mocked.expense.create).not.toHaveBeenCalled()
    expect(mocked.activity.create).not.toHaveBeenCalled()
  })

  it('rejects editing an expense with FORBIDDEN and writes nothing', async () => {
    await expect(updateExpense('g1', 'e1', formValues)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(mocked.expense.update).not.toHaveBeenCalled()
    expect(mocked.activity.create).not.toHaveBeenCalled()
  })

  it('rejects deleting an expense with FORBIDDEN and deletes nothing', async () => {
    await expect(deleteExpense('g1', 'e1')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(mocked.expense.delete).not.toHaveBeenCalled()
    expect(mocked.activity.create).not.toHaveBeenCalled()
  })
})

describe('expense writes on an open group', () => {
  it('still creates the expense', async () => {
    mocked.group.findUnique.mockResolvedValue(openGroup)
    mocked.expense.create.mockResolvedValue({ id: 'new-expense' })

    await expect(
      createExpense(formValues, 'g1', undefined, 'new-expense'),
    ).resolves.toEqual({ id: 'new-expense' })
    expect(mocked.expense.create).toHaveBeenCalledTimes(1)
  })
})

describe('closeGroup / reopenGroup', () => {
  it('closes an open group with a conditional update', async () => {
    mocked.group.updateMany.mockResolvedValue({ count: 1 })

    await closeGroup('g1')

    expect(mocked.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'g1', closedAt: null },
      data: { closedAt: expect.any(Date) },
    })
  })

  it('reopens a closed group by clearing closedAt', async () => {
    mocked.group.updateMany.mockResolvedValue({ count: 1 })

    await reopenGroup('g1')

    expect(mocked.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'g1', closedAt: { not: null } },
      data: { closedAt: null },
    })
  })

  it('rejects closing an already closed group with CONFLICT', async () => {
    mocked.group.updateMany.mockResolvedValue({ count: 0 })
    mocked.group.findUnique.mockResolvedValue(closedGroup)

    await expect(closeGroup('g1')).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects an unknown group with NOT_FOUND', async () => {
    mocked.group.updateMany.mockResolvedValue({ count: 0 })
    mocked.group.findUnique.mockResolvedValue(null)

    await expect(reopenGroup('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
})
