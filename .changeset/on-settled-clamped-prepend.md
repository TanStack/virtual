---
'@tanstack/virtual-core': patch
---

Do not report `onSettled(true)` for a `scrollToIndex` command whose target was clamped short by a short sizer when a prepend lands before reconcile rewrites it. The command stays in flight and lands on the row's target once the sizer has grown, instead of ending short of it.
