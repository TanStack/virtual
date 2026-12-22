---
'@tanstack/virtual-core': patch
---

Do not report `onSettled(true)` for a `scrollToIndex` command whose target was clamped short by a short sizer: a prepend no longer ends it at the anchor offset, and reconcile keeps it in flight instead of settling at the clamped offset. The command lands on the row's target once the sizer has grown, or reports `false` from the safety valve if it never does.
