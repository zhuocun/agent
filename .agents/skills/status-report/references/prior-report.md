# Prior report

Apply this file when a prior report exists, before marking movement in the table or writing `Changes since`.

## Changes since

Bullets, cap five. On overflow, fold changes of the same kind into one bullet, then keep the most consequential; the delta markers still show every status and count change on the subtask rows the table prints. A change qualifies only if it altered a subtask's status, closed a task, altered a progress count, or opened or closed an `Action required` item. Each bullet states the change, what it means, and a reference. Never restate a current count on its own; a count may appear only as the endpoint of a stated transition. **Effort is not a change.**

## Delta markers

- Mark movement in the cell: `(unchanged)` only where the row's status moved but its count did not, `(new)` for a row absent then, after the cell's value, as in `— (new)`, `(+n)` for a changed count, `(was <status>)` for a changed status. `(was <status>)` follows the Status value in the Status cell, and every other marker goes in Progress; the status vocabulary applies to the value before the marker. Mark only rows that changed; a delta on every row is noise. Task rows carry no marker: a closed task's row is itself the record of its closure, and a folded count shows the current state only.
- If a printed subtask's unit or denominator changed, write `(rebaselined from <old count>)` and make the rebaseline a `Changes since` bullet.
