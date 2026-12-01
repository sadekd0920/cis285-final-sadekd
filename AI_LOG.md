# AI log - CIS 285 Final Project (F1 Close a group)

AI tool: **Claude Code** (Claude Opus 5.5), running in the Claude desktop app. It
read the code, wrote files, and ran commands in Docker containers that match the
Codespace (Node 24 + PostgreSQL 17).

| # | Step | Key prompt (summary) | What the AI produced | What I checked or changed |
|---|---|---|---|---|
| 1 | Setup | Pasted the full assignment, then "help me do it". | Cloned the template, made the branch `feature/sadekd-final`, picked F1 (smallest DB change, and the easiest to show a rejected input). | Confirmed the feature choice. |
| 2 | Part A | "Read prisma/schema.prisma and write a PlantUML class diagram of all models, enums and relationships." / "Read src/app, src/trpc/routers and src/lib and write a PlantUML component diagram of the layers and who calls whom." | `design/final/data-model.puml`, `design/final/architecture.puml`. | Previewed both with the PlantUML extension. The AI noted that `Activity.expenseId` and `RecurringExpenseLink.groupId` are plain strings, not relations. |
| 3 | Part A | "Trace 'add an expense' from the React form to the database, naming the actual files." | Section 1 of `docs/final/feature-plan.md`: a 7-step trace from `create/page.tsx` through `create.procedure.ts` and `createExpense()` to the inserted rows. | Checked each file name against the code. |
| 4 | Part B | "Plan F1 Close a group with the given outline: affected files, FR-01..FR-05 in Given/When/Then, one NFR, design, sequence diagram." | Sections 2-4 of the plan and `design/final/sequence.puml`. | The AI found that recurring expenses are auto-created when a group is read, and added "pause recurring expenses while closed" to the design. |
| 5 | Implement | The Step 3 prompt from the assignment (follow existing patterns, zod validation, migration, 3+ Jest tests, `seed:demo`). | `closedAt` column and migration `20261201000000_add_group_closed_at`; `src/lib/group-closure.ts`; `closeGroup`/`reopenGroup` plus guards in `src/lib/api.ts`; `groups.close`/`groups.reopen` procedures; Closed banner, Settings card and error toast; `src/scripts/seed-demo.ts`. | The AI used `pg` in the seed script because the generated Prisma client is ESM-only (same reason as `perf/seed.ts`). |
| 6 | Test | "Run npm test and npm run check-types, fix any problems you caused." | 14 new tests. The first run failed because `nanoid` is ESM-only; the AI mocked `./random` as `api.test.ts` already does. Final result: 46/46 suites, 538/538 tests, types OK (554 after the review fixes in row 8). | Re-ran it myself in the Codespace. |
| 7 | Manual test | "Open the app and test every FR in the browser." | Drove the app in a browser: closed banner, rejected create (toast), reopen, successful create, close from Settings, and API calls for 400/404/409/403. | Recorded the results in the Test results table. |
| 8 | AI review | **ChatGPT**: "Review this feature plan... Are the functional requirements testable and complete? Is anything missing from the design (edge cases, validation, data model)? Give at most 5 concrete suggestions." | 5 suggestions: permissions, a close/create race, more edge cases, recurring behaviour, a database-level safeguard. It rated edge cases and concurrency "Needs improvement". | Gave the review to Claude Code: "Apply what is worth applying." It added a Postgres trigger (FOR SHARE) and a conditional delete for the race, and documented permissions and recurring behaviour. While checking the edge cases it found a **real bypass**: `getExpense()` ignores `groupId`, so an open group's id could edit or delete a closed group's expense. Fixed, and 8 tests added (554 total). I watched it prove the race fix with two real Postgres sessions. Details: feature-plan.md section 5. |

## Lessons

- The guard sits in `src/lib/api.ts`, not the UI, so every path that writes expenses is blocked, including direct API calls and the receipt-scan flow.
- The AI followed existing patterns closely (`restore.procedure.ts`, `delete-group-notice.tsx`, `api.test.ts` mocks), which kept the diff small.
- I made sure it only reported test results it had actually run.
- The second-AI review was worth it: a "what about mismatched ids?" question led straight to a real bug.
