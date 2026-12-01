/**
 * `npm run seed:demo` - creates the CIS 285 demo group at /groups/final-demo.
 *
 * Idempotent: the group (and, by cascade, its participants, expenses and
 * activity) is deleted and recreated in one transaction, so running it twice
 * leaves exactly the same data. The group is seeded **closed** so the F1
 * "Close a group" feature is visible as soon as the page opens.
 *
 * Uses `pg` directly rather than Prisma, like perf/seed.ts: the generated
 * Prisma 7 client is ESM-only and cannot be required from tsx's CommonJS context.
 */
import 'dotenv/config'
import { Client } from 'pg'

const GROUP_ID = 'final-demo'

const participants = [
  { id: 'final-demo-alice', name: 'Alice' },
  { id: 'final-demo-bob', name: 'Bob' },
  { id: 'final-demo-carol', name: 'Carol' },
]

// amount in cents; categoryId from the 20240108194443_add_categories migration
const expenses = [
  {
    id: 'final-demo-e1',
    title: 'Cabin rental',
    amount: 45000,
    categoryId: 18,
    date: '2026-11-20',
    paidBy: 'final-demo-alice',
  },
  {
    id: 'final-demo-e2',
    title: 'Groceries',
    amount: 8640,
    categoryId: 9,
    date: '2026-11-21',
    paidBy: 'final-demo-bob',
  },
  {
    id: 'final-demo-e3',
    title: 'Dinner out',
    amount: 12300,
    categoryId: 8,
    date: '2026-11-22',
    paidBy: 'final-demo-carol',
  },
  {
    id: 'final-demo-e4',
    title: 'Gas',
    amount: 6000,
    categoryId: 0,
    date: '2026-11-23',
    paidBy: 'final-demo-alice',
  },
]

async function main() {
  const connectionString =
    process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_PRISMA_URL
  if (!connectionString)
    throw new Error('Set POSTGRES_URL_NON_POOLING or POSTGRES_PRISMA_URL')

  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM "Group" WHERE id = $1', [GROUP_ID])
    await client.query(
      `INSERT INTO "Group" (id, name, information, currency, "currencyCode")
       VALUES ($1, $2, $3, '$', 'USD')`,
      [
        GROUP_ID,
        'Final demo trip',
        'CIS 285 demo group. It is closed: try adding, editing or deleting an expense, then reopen it from the banner or the Settings tab.',
      ],
    )
    for (const p of participants) {
      await client.query(
        'INSERT INTO "Participant" (id, name, "groupId") VALUES ($1, $2, $3)',
        [p.id, p.name, GROUP_ID],
      )
    }
    for (const e of expenses) {
      await client.query(
        `INSERT INTO "Expense" (id, "groupId", "expenseDate", title, "categoryId", amount, "paidById", "splitMode")
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'EVENLY')`,
        [e.id, GROUP_ID, e.date, e.title, e.categoryId, e.amount, e.paidBy],
      )
      for (const p of participants) {
        await client.query(
          'INSERT INTO "ExpensePaidFor" ("expenseId", "participantId", shares) VALUES ($1, $2, 1)',
          [e.id, p.id],
        )
      }
    }
    // Close the group last: the database trigger rejects expenses added to a
    // closed group, exactly like the app does.
    await client.query('UPDATE "Group" SET "closedAt" = now() WHERE id = $1', [
      GROUP_ID,
    ])
    await client.query('COMMIT')
    console.log(
      `Seeded group "${GROUP_ID}" (closed) with ${participants.length} participants and ${expenses.length} expenses.`,
    )
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
