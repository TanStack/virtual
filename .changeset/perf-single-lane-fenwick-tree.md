---
'@tanstack/virtual-core': patch
---

Resize rows of a long single-lane list faster. When the row starts and size changes are whole pixels (safe integers), repeated resizes of a few rows at a time now update O(log n) nodes of a Fenwick tree each instead of the start of every row after them. The first resizes after a rebuild, and batches that resize many rows at once, still take linear time. Lists with fractional offsets keep adding them row by row, and all offsets are exactly the same as before.
