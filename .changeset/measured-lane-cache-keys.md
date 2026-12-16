---
'@tanstack/virtual-core': patch
---

With `laneAssignmentMode: 'measured'`, cache each item's lane by its key, like its size, so items keep their lanes and the lanes stay level after items are prepended, removed or reordered.
