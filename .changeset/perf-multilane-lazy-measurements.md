---
'@tanstack/virtual-core': patch
---

Make lists with `lanes > 1` much faster to mount and rebuild. Like a single lane, they now keep positions, sizes and lanes in typed arrays and build a `VirtualItem` only when it is read. With `laneAssignmentMode: 'estimate'` and the default `getItemKey`, a resize now updates the positions of later items in the affected lanes in place, instead of measuring and placing every later item again. Scrolling also reads the typed arrays directly, with one lane or several. `resizeItem` now ignores an index that is not an integer.
