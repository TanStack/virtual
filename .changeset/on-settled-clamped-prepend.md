---
'@tanstack/virtual-core': patch
---

Do not report `onSettled(true)` for a `scrollToIndex` command whose target was clamped short by a short sizer while its row is outside the viewport: a prepend no longer ends it at the anchor offset, and reconcile keeps it in flight instead of settling at the clamped offset. The command lands on the row's target once the sizer has grown, or reports `false` from the safety valve if it never does. A clamped target whose row is still in view counts as reached, and a prepend keeps the reader on that row.
