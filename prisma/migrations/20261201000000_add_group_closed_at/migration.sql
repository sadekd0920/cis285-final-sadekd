-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "closedAt" TIMESTAMP(3);

-- Database-level safeguard for closed groups (CIS 285 F1).
-- The app checks the group in src/lib/api.ts first and returns a friendly
-- FORBIDDEN error; this trigger closes the race where a group is closed between
-- that check and the write, and covers any future write path that skips it.
-- FOR SHARE makes the write wait for an in-progress close to commit, then see it.
-- DELETE is not covered here so that deleting a group can still cascade to its
-- expenses; deletes are guarded in deleteExpense().
CREATE FUNCTION "reject_expense_write_in_closed_group"() RETURNS trigger AS $$
DECLARE
  closed_at TIMESTAMP(3);
BEGIN
  SELECT "closedAt" INTO closed_at FROM "Group" WHERE "id" = NEW."groupId" FOR SHARE;
  IF closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'GROUP_CLOSED: group % is closed', NEW."groupId"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "expense_reject_closed_group"
  BEFORE INSERT OR UPDATE ON "Expense"
  FOR EACH ROW EXECUTE FUNCTION "reject_expense_write_in_closed_group"();
