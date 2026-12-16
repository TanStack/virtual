---
'@tanstack/virtual-core': patch
---

With `lanes > 1`, `getVirtualItemForOffset` now returns the row that covers the offset. It binary searched the rows by `start`, which is only ordered within a lane and goes out of order after a resize, so it could land on a row far from the offset. The `anchorTo: 'end'` prepend anchor and the smooth `scrollToOffset` measurement buffer follow the same lookup.
