---
'@tanstack/virtual-core': minor
'@tanstack/react-virtual': patch
---

In a multi-lane layout, render an item that reaches into the viewport from far above (such as one very tall item) on its own, instead of every item between it and the visible rows. `getVirtualIndexes()` can now skip indexes, and `range.covering` lists the items added this way.
