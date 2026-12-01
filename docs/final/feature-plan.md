# Feature plan: F1 Close a group

Once a trip or shared flat is settled, a group should be "frozen" so nobody changes
the numbers by accident. This feature adds a **Close group / Reopen group** button.
While a group is closed, the server rejects new, edited and deleted expenses, and
every group page shows a **Closed** banner.

## 1. Existing system (Part A)

### Architecture (`design/final/architecture.puml`)

Spliit is one Next.js (App Router) application. The browser runs React client
components from `src/app/` and shared UI from `src/components/` (shadcn/ui in
`src/components/ui/`). Components never talk to the database: they call the tRPC
React client (`src/trpc/client.tsx`), which sends batched HTTP requests to a single
route handler, `src/app/api/trpc/[trpc]/route.ts`. That handler dispatches to the
`appRouter` (`src/trpc/routers/_app.ts`), which is split into `groups` (with nested
`expenses`, `balances`, `stats` and `activities` routers) and `categories`. Each
procedure is one `*.procedure.ts` file built from `baseProcedure` in
`src/trpc/init.ts`; it validates its input with zod (often re-using
`src/lib/schemas.ts`) and then calls a function in `src/lib/api.ts`, or pure helpers
such as `balances.ts` and `totals.ts`. `api.ts` is the only data-access layer: it uses
the Prisma client from `src/lib/prisma.ts` (Prisma 7 with the `pg` driver adapter),
which is generated into `src/generated/prisma` from `prisma/schema.prisma` and talks
to PostgreSQL. The other API routes (`cron`, `health`, `s3-upload`) also go through
`api.ts`.

### Data model (`design/final/data-model.puml`)

A **Group** is the root aggregate: it owns many **Participant**s, **Expense**s and
**Activity** rows, all deleted in cascade with the group. Every Expense is paid by
exactly one Participant (`paidById`) and is split between one or more participants
through the join table **ExpensePaidFor** (composite key `expenseId + participantId`,
with `shares`). An Expense optionally belongs to one **Category** (id `0` is the
default "General"), may have many **ExpenseDocument** images (receipts), and, if it
recurs, has at most one **RecurringExpenseLink** that schedules the next occurrence.
Three enums constrain values: **SplitMode** (how shares are interpreted),
**RecurrenceRule** (NONE/DAILY/WEEKLY/MONTHLY/YEARLY) and **ActivityType** (what an
Activity row records). Amounts are stored as integers in minor units (cents).
`Activity.participantId/expenseId` and `RecurringExpenseLink.groupId` are plain
strings, not foreign keys.

### Request trace: "add an expense"

1. **Page** - `src/app/groups/[groupId]/expenses/create/page.tsx` (server component)
   renders `CreateExpenseForm` (`.../expenses/create-expense-form.tsx`).
2. **Form** - `CreateExpenseForm` loads the group and categories with
   `trpc.groups.get` / `trpc.categories.list`, then renders `ExpenseForm`
   (`.../expenses/expense-form.tsx`). That form uses `react-hook-form` with
   `zodResolver(expenseFormSchema)` from `src/lib/schemas.ts`, so the input is
   validated in the browser first. On submit it converts amounts to minor units and
   calls `onSubmit`.
3. **tRPC client** - `onSubmit` calls
   `trpc.groups.expenses.create.useMutation().mutateAsync({ groupId, expenseFormValues, participantId, expenseId })`.
   `src/trpc/client.tsx` serialises it with superjson and POSTs to
   `/api/trpc/groups.expenses.create` (`httpBatchLink`).
4. **Route** - `src/app/api/trpc/[trpc]/route.ts` runs `fetchRequestHandler` with
   `appRouter` -> `groupsRouter` (`src/trpc/routers/groups/index.ts`) ->
   `groupExpensesRouter` (`.../groups/expenses/index.ts`).
5. **Procedure + server validation** -
   `src/trpc/routers/groups/expenses/create.procedure.ts` validates the input again
   on the server with `z.object({ groupId, expenseFormValues: expenseFormSchema, participantId?, expenseId? })`
   and calls `createExpense()`.
6. **Business logic** - `createExpense()` in `src/lib/api.ts` loads the group
   (`getGroup`), checks that the payer and every `paidFor` participant belong to it,
   writes a `CREATE_EXPENSE` row with `logActivity()`, and calls
   `prisma.expense.create()` with nested `paidFor.createMany`, `documents.createMany`
   and, for recurring expenses, `recurringExpenseLink.create`.
7. **Database** - the Prisma client (`src/lib/prisma.ts`) inserts rows into
   `Activity`, `Expense`, `ExpensePaidFor` (and `ExpenseDocument`,
   `RecurringExpenseLink`) in PostgreSQL. The mutation returns `{ expenseId }`; the
   form invalidates the `groups.expenses` and `groups.stats` queries and navigates
   back to `/groups/[groupId]`.

## 2. Existing code I will change

| File | What it does today |
|---|---|
| `prisma/schema.prisma` | Defines all models; I add `Group.closedAt`. |
| `prisma/migrations/20261201000000_add_group_closed_at/` (new) | New migration that adds the column and the closed-group trigger on `Expense`. |
| `src/lib/api.ts` | All database access; `createExpense`, `updateExpense`, `deleteExpense` get a closed-group guard, `createRecurringExpenses` skips closed groups, and new `closeGroup` / `reopenGroup` are added. |
| `src/lib/group-closure.ts` (new) | Pure rules: `isGroupClosed`, `assertGroupOpen`, `groupClosedError`. |
| `src/trpc/routers/groups/index.ts` | Registers the group procedures; I add `close` and `reopen`. |
| `src/trpc/routers/groups/close.procedure.ts`, `reopen.procedure.ts` (new) | The two new mutations. |
| `src/trpc/routers/groups/expenses/{create,update,delete}.procedure.ts` | Expense mutations. Not edited: they already go through `api.ts`, where the guard lives. |
| `src/app/groups/[groupId]/layout.client.tsx` | Wraps every group page with header and notices; I add the Closed banner. |
| `src/app/groups/[groupId]/closed-group-notice.tsx` (new) | The "Closed" banner with a Reopen button (modelled on `delete-group-notice.tsx`). |
| `src/app/groups/[groupId]/edit/edit-group.tsx` | Group settings page; I add the Close/Reopen card. |
| `src/app/groups/[groupId]/edit/group-closure-button.tsx` (new) | Close/Reopen button. |
| `src/app/groups/[groupId]/expenses/create-expense-form.tsx`, `edit-expense-form.tsx` | Call the expense mutations; I show a toast when the server rejects them. |
| `messages/en-US.json` | UI strings; new `ClosedGroup` section. |
| `src/scripts/seed-demo.ts` (new), `package.json` | `npm run seed:demo` creates the `final-demo` group. |

## 3. Requirements

**FR-01 Close a group.**
Given an open group, when a user clicks **Close group** on the group settings page,
then `Group.closedAt` is set to the current time and the button changes to
**Reopen group**.

**FR-02 Closed banner.**
Given a closed group, when any page under `/groups/[groupId]` (expenses, balances,
stats, activity, settings) is opened, then a red **Closed** banner is shown with the
close date and a **Reopen group** button.

**FR-03 Server rejects expense changes.**
Given a closed group, when any client calls `groups.expenses.create`, `update` or
`delete` (through the UI or directly), then the server responds with a `FORBIDDEN`
tRPC error, no `Expense`/`Activity` row is written or removed, and the UI shows a
"This group is closed" toast.

**FR-04 Reopen a group.**
Given a closed group, when a user clicks **Reopen group**, then `closedAt` becomes
`null`, the banner disappears and expenses can again be created, edited and deleted.

**FR-05 Input validation.**
Given a `groups.close` / `groups.reopen` call, when `groupId` is empty, unknown, or
the group is already in the requested state, then the server rejects it
(`BAD_REQUEST`, `NOT_FOUND` or `CONFLICT`) and nothing changes. Given an expense
update or delete whose `expenseId` belongs to a different group than `groupId`,
then the server rejects it (`NOT_FOUND`) and nothing changes, so an open group's id
cannot be used to change a closed group's expense. Closing, reopening and closing
again in a row each succeed.

**FR-06 No race with closing.**
Given an expense create, update or delete that is in progress when the group is
closed, then either the write finishes before the close (as if it came first) or
it is rejected with `FORBIDDEN`. An expense is never written to a group after its
close has committed.

**NFR-01 No regressions.** All existing Jest tests (`npm test`) and the type check
(`npm run check-types`) still pass, and open groups (every existing group, since the
column defaults to `NULL`) behave exactly as before.

**Out of scope.** Per-user permissions. Spliit has no user accounts: anyone with a
group's link can already rename it, change its participants or schedule its
deletion, so anyone with the link can also close or reopen it. This is an
intentional trade-off. Closing protects against *accidental* changes, not against
a participant who deliberately reopens the group, and every close and reopen is
visible in the banner. An owner role would need accounts first. Also out of scope: blocking edits to the group's
name/participants while closed; new `ActivityType` values for close/reopen; translating
the new strings into the other 30+ locales (they fall back to English).

## 4. Design

**Database.** Add a nullable timestamp to `Group`:

```prisma
model Group {
  ...
  closedAt DateTime?   // null = open
}
```

Migration `20261201000000_add_group_closed_at`:
`ALTER TABLE "Group" ADD COLUMN "closedAt" TIMESTAMP(3);`, plus the trigger described under *Concurrency* below. A timestamp (rather than a
boolean) also tells the banner *when* the group was closed. Existing rows get `NULL`
(open), so the migration is safe on existing data.

**API.**

| Procedure | Input (zod) | Behaviour |
|---|---|---|
| `groups.close` (new) | `{ groupId: z.string().min(1), participantId: z.string().optional() }` | `closeGroup()`: a single conditional `updateMany({ where: { id, closedAt: null } })`, so two concurrent clicks cannot both succeed; `NOT_FOUND` if the group does not exist, `CONFLICT` if already closed. |
| `groups.reopen` (new) | same | `reopenGroup()`: `updateMany({ where: { id, closedAt: { not: null } } })`; `NOT_FOUND` / `CONFLICT` likewise. |
| `groups.expenses.create` / `update` / `delete` (behaviour changed) | unchanged | `createExpense`, `updateExpense`, `deleteExpense` load the group and call `assertGroupOpen(group)`, which throws `TRPCError({ code: 'FORBIDDEN' })` before anything is written. |
| `groups.get` (unchanged) | - | Already returns the whole `Group` row, so `closedAt` reaches the client with no change. |

The rule lives in one pure module, `src/lib/group-closure.ts`, so it is unit-tested
without a database and shared by every write path.

**Every path that writes expenses** (added after the AI review):

| Path | How it is guarded |
|---|---|
| Create (form, receipt scan, direct API) | `createExpense` -> `assertGroupOpen`, plus the database trigger |
| Edit | `updateExpense` -> `assertGroupOpen` + expense must belong to `groupId`, plus the trigger |
| Delete | `deleteExpense` -> `assertGroupOpen` + one conditional `deleteMany` (`id`, `groupId`, `group.closedAt = null`) |
| Recurring generation (`createRecurringExpenses`) | Query skips links whose group is closed, plus the trigger |
| Any future or manual SQL write | The trigger (INSERT/UPDATE) |

**Concurrency** (FR-06). The app check alone leaves a gap: a request could pass
`assertGroupOpen`, then someone closes the group, then the request writes. The
migration therefore also creates a `BEFORE INSERT OR UPDATE` trigger on `Expense`
that reads the group row `FOR SHARE` and raises `GROUP_CLOSED` if it is closed.
`FOR SHARE` makes the write wait for an in-progress close to commit and then see it.
A close that has not started yet simply happens after the write. `toGroupClosedError`
maps the trigger's error to the same `FORBIDDEN` response. Deletes use a single
conditional `deleteMany` instead of a trigger, so that deleting a whole group can
still cascade to its expenses.

**Recurring expenses while closed.** Spliit has no scheduler: due occurrences are
created lazily by `createRecurringExpenses()` each time a group's expenses are
listed. While a group is closed, that query skips its links, so nothing is generated.
On the first read after reopening, every missed occurrence is created at once, with
its original date (for example, three weekly expenses after three weeks closed).
Duplicates are prevented by the existing logic: each occurrence is created in a
transaction that also sets `nextExpenseCreatedAt` on its link with a conditional
update (`nextExpenseCreatedAt: null`), so a second concurrent pass fails and is
rolled back. If the group is closed again during that pass, the trigger rejects the
remaining inserts, the error is caught and logged, and the rest resume after the
next reopen.

**UI.**

* Every group page: `ClosedGroupNotice` (red card, title "Closed", text "This group
  was closed on {date}. Expenses can no longer be added, edited or deleted.",
  button **Reopen group**) under the header, rendered by `layout.client.tsx`.
* Settings page (`/groups/[groupId]/edit`): a "Close group" card above the group form,
  with a **Close group** / **Reopen group** button.
* Expense create/edit pages: when the mutation fails, a destructive toast shows the
  server's message, so the rejection is visible.

```
+------------------------------------------------------+
| Final demo trip                     [Expenses|...]   |
+------------------------------------------------------+
| ! Closed                                             |
|   This group was closed on December 1, 2026.         |
|   Expenses can no longer be added, edited or deleted.|
|   [ Reopen group ]                                   |
+------------------------------------------------------+
| Expenses ...                                         |
```

**Sequence diagram.** `design/final/sequence.puml` shows closing a group
(button -> `groups.close` -> `closeGroup` -> `UPDATE "Group"`), then a rejected
`groups.expenses.create` (-> `createExpense` -> `assertGroupOpen` throws
`FORBIDDEN` -> toast).

**Demo data.** `npm run seed:demo` (`src/scripts/seed-demo.ts`, using `pg` like
`perf/seed.ts` because the generated Prisma client is ESM-only) deletes and recreates
group `final-demo` ("Final demo trip", participants Alice, Bob and Carol, four
expenses) and sets it **closed**, so `/groups/final-demo` shows the banner
straight away. Running it twice gives the same result.

## 5. AI review

Reviewer: **ChatGPT** (a different AI from the one that wrote the plan), prompted:
"Review this feature plan for a Next.js / tRPC / Prisma / PostgreSQL expense-sharing
app (Spliit)... Are the functional requirements testable and complete? Is anything
missing from the design? Give at most 5 concrete suggestions." Overall verdict:
requirements, testability, API and data model "Good"; edge cases and concurrency
"Needs improvement".

| # | Suggestion (priority) | Decision and change |
|---|---|---|
| 1 | Define who may close/reopen; at least document the trade-off (Medium) | **Documented.** Spliit has no accounts, so an owner role is out of scope; the trade-off is explained under *Out of scope*. |
| 2 | Race between closing and creating an expense (High) | **Applied.** New FR-06. The migration adds a `FOR SHARE` trigger on `Expense`, deletes use one conditional `deleteMany`, and the trigger error maps to `FORBIDDEN`. Verified with two real Postgres sessions (section 6). |
| 3 | More edge cases: zero expenses, repeated close/reopen, malformed ids, group id that does not match the expense (High) | **Applied.** Investigating this found a **real bypass**: `getExpense()` ignores `groupId`, so an open group's id could edit or delete a closed group's expense. Fixed in `updateExpense`/`deleteExpense`; FR-05 extended; tests added for the mismatch and for close/reopen/close. Closing a group with zero expenses needs no special case (`closeGroup` never reads expenses). |
| 4 | Clarify recurring behaviour: catch-up, duplicates, trigger timing, close during generation (High) | **Documented** under *Recurring expenses while closed*, based on how `createRecurringExpenses()` already works. |
| 5 | Database-level safeguard and a list of every write path (Medium) | **Applied.** The trigger is the database-level safeguard; the *Every path that writes expenses* table lists each path and its guard. An index on `closedAt` is not needed (it is only read by primary-key lookups). |

## 6. Test results

Run on 2026-12-01 with Node 24 and PostgreSQL 17: `npm test` gave **46 suites,
538 tests passed, 0 failed** (Spliit runs every test twice, once in
America/Los_Angeles and once in Pacific/Auckland). `npm run check-types`, `npm run lint`
(0 errors) and `npm run check-formatting` passed, and GitHub Actions CI is green.
New tests: `src/lib/group-closure.test.ts` (8) and `src/lib/api-group-closure.test.ts` (14).

After the AI review (section 5), the run was repeated on a freshly migrated database:
**46 suites, 554 tests passed, 0 failed**.

| Requirement | How it was tested | Result |
|---|---|---|
| FR-01 Close a group | Unit: `closeGroup / reopenGroup > closes an open group with a conditional update`. Manual: Settings tab -> **Close group** -> banner appears, button becomes **Reopen group**. | Pass |
| FR-02 Closed banner | Manual: `/groups/final-demo` (seeded closed) shows the red **Closed** banner on Expenses, Create expense and Settings pages. | Pass |
| FR-03 Server rejects expense changes | Unit: `rejects creating / editing / deleting an expense with FORBIDDEN and writes nothing` (3 tests); `assertGroupOpen > throws a FORBIDDEN tRPC error`. Manual: submitting a new expense on the closed group shows the "Group is closed" toast and no expense is added; a direct `groups.expenses.delete` call returns `403 FORBIDDEN`. | Pass |
| FR-04 Reopen a group | Unit: `reopens a closed group by clearing closedAt`; `expense writes on an open group > still creates the expense`. Manual: **Reopen group** in the banner -> banner disappears and the same expense saves. | Pass |
| FR-05 Input validation | Unit: `rejects closing an already closed group with CONFLICT`, `rejects an unknown group with NOT_FOUND`, `closureConflictError` tests. Manual API calls: empty `groupId` -> `400 BAD_REQUEST` (zod), unknown id -> `404 NOT_FOUND`, already closed -> `409 CONFLICT`. | Pass |
| FR-05 (mismatched ids) | Unit: `rejects deleting / editing an expense of another group`, `handles close, reopen, close in a row`. Manual API call: `groups.expenses.delete` with an open group's id and a closed group's expense id -> `404 NOT_FOUND`, expense kept. | Pass |
| FR-06 No race with closing | Unit: `returns FORBIDDEN when the group is closed between the check and the delete`, `... when the database trigger rejects a create`, `toGroupClosedError` tests. Postgres, two real sessions: A runs `UPDATE "Group" SET "closedAt"=now()` and holds its transaction 3 s; B inserts an expense meanwhile -> B waits for A, then fails with `GROUP_CLOSED`. Direct `INSERT`/`UPDATE` on a closed group's expense also fail; an open group still accepts inserts; deleting a closed group still cascades to its expenses. | Pass |
| NFR-01 No regressions | All 44 pre-existing suites still pass; `check-types` passes; open groups create expenses as before. | Pass |
