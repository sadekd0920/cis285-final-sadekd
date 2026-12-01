import { TRPCError } from '@trpc/server'

// Rules for closing a group (CIS 285 F1). A closed group keeps all its data but
// rejects new, edited and deleted expenses until it is reopened. Kept free of
// Prisma so the rules can be unit-tested without a database.

export const GROUP_CLOSED_MESSAGE =
  'This group is closed. Reopen it to add, edit or delete expenses.'

type ClosableGroup = { closedAt?: Date | null }

export function isGroupClosed(group: ClosableGroup): boolean {
  // `!= null` so a missing value (e.g. a row loaded without the column) is open.
  return group.closedAt != null
}

/** Throws a FORBIDDEN tRPC error if the group is closed. */
export function assertGroupOpen(group: ClosableGroup): void {
  if (isGroupClosed(group)) {
    throw new TRPCError({ code: 'FORBIDDEN', message: GROUP_CLOSED_MESSAGE })
  }
}

/**
 * Explains why a close or reopen request changed nothing, given the group as it
 * is now (or null if it does not exist).
 */
export function closureConflictError(
  group: ClosableGroup | null,
  action: 'close' | 'reopen',
): TRPCError {
  if (!group) {
    return new TRPCError({ code: 'NOT_FOUND', message: 'Invalid group ID' })
  }
  return new TRPCError({
    code: 'CONFLICT',
    message:
      action === 'close'
        ? 'This group is already closed.'
        : 'This group is already open.',
  })
}
