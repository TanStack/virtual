---
'@tanstack/virtual-core': patch
---

Resize rows of a long single-lane list faster. When the row starts and size changes are whole pixels (safe integers), repeated resizes of a few rows at a time now update O(sqrt(n)) sequential entries in a power-of-2 block shift table instead of shifting the start of every row after them, while keeping O(1) offset lookups. The first resizes after a rebuild, small lists, and dense batches still take linear time. Lists with fractional offsets keep adding them row by row, and all offsets are bit-for-bit identical to before.
