# Illustrations

Apply this file when a report has or adds any illustration. Omit an optional illustration that merely duplicates an easy scan or makes the report harder to read.

## Licensed illustrations

- **Conditional, dependency graph:** include only when a chain of `After` dependencies has at least two edges across three subtasks and the graph makes its indirect effects easier to see. One edge and a shared predecessor are already expressed by the Dependency cells. Use ASCII art in a fenced block if legible, otherwise one predecessor per line with its dependents comma-separated. Place it above the table.
- **Conditional, progress bars:** use only for a small enumerable denominator of at most 12, when the symbols are distinguishable at the destination and help the reader scan comparable units. Explain the symbols once, for example `█ done, · remaining`; retain the numeric count and unit. A bar has exactly as many cells as the denominator and filled cells as the numerator: `3/5` is `███··`. It measures unit count, never effort. The count and unit remain the claim; omit the bar when it adds width without helping the reader. If two outcome axes need bars, label each axis; neither may hide the other. Omit bars for unknown totals, unlike-unit comparisons or crowded cells. Do not add another rendering beside a value unless this exact-unit rule makes it mechanically checkable.
- **Conditional, milestone track:** only when named milestones already exist outside the report.

## Rejected illustrations

**Rejected outright:** a line or tally that counts rows by status; progress bars whose cell count differs from the denominator; sparklines; burn or trend indicators.
