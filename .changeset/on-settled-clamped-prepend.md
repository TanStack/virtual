---
'@tanstack/virtual-core': patch
---

Do not report `onSettled(true)` for a `scrollToIndex` command whose target was clamped short by a short sizer when a prepend ends it: the prepend retires the command with `reached = false` instead of treating the clamped offset as landed. Unclamped landed commands still report `true` and keep the reader on their row.
