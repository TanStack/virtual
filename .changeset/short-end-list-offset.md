---
'@tanstack/virtual-core': patch
---

Fix `scrollOffset` staying above 0 on an end-anchored list that fits its viewport when its rows were measured before the scroll element was attached (rows drawn with `initialRect`) or when `followOnAppend` filled it. Commands to the end, to the first row or to offset 0 now settle at once instead of waiting 5 seconds and reporting `onSettled(false)`.
