---
'@tanstack/virtual-core': patch
---

Make scroll events cheaper. The calls every scroll event makes (`calculateRange`, `getVirtualIndexes`, `getVirtualItems`) no longer allocate dependency arrays. With a single lane, scrolling from inside a row to another offset that shows the same rows returns the previous range without searching for it again. An offset exactly on the start of a row is still searched for, even when the rows stay the same.
