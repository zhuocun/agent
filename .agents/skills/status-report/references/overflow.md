# Overflow

Apply this file when the Tasks table would exceed 10 tasks or 20 table rows or has a rolled or folded row, or when more than five items qualify for `Action required`.

## Tasks table cap

When over either cap, first roll the closed tasks: the `Done` ones into one row at the top of the table and the `Dropped` ones into one row at the bottom, each row naming its tasks in Work and writing their shared Status. Then fold all of an open task's subtask rows at once into a count in its task row's Progress, in the order `blocked · stalled · not started · running · waiting · on hold · scheduled · done · dropped · unknown`, for example `1 blocked · 2 waiting · 3 done`. Retain unverified qualifiers on folded counts. A folded task row keeps the place in the task order that its subtasks give it. Fold first the tasks that have no `Blocked`, `Stalled`, `Not started`, `Running` or unknown-status subtask, then the others, until the table fits 20 rows or every task is folded. Decide every status before rolling or folding. A Dependency cell or `Dispatch` line that names a folded subtask still writes its `<Task> / <Subtask>` path, and `Dispatch` lines keep the table order from before folding. A folded `Blocked` subtask still has its `Action required` item, a folded `Stalled` or `Not started` subtask still has what pass 5 gives it, and a folded `Running` subtask's model and as-of evidence move into its task row's Evidence cell. If more than 10 open tasks remain, print them all — complete picture outranks concision.

## Action required overflow

Keep every item that matches a subtask. If those items alone exceed five, merge the ones that share an owner and a type, each merged item naming every subtask and unblocking condition it covers, and print them all. Fill any places left under five with the most consequential other items. If any item was left out, end the slot with one line, outside the cap, stating how many were left out and where they are tracked.
