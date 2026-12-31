---
'@tanstack/virtual-core': patch
---

Make lists with `lanes > 1` much faster to mount, resize and rebuild. Like a single lane, they now keep positions, sizes and lanes in typed arrays and build a `VirtualItem` only when it is read. With `laneAssignmentMode: 'estimate'`, a resize now updates the positions of later items in place, also with a custom `getItemKey`, instead of measuring and placing every later item again. As with a single lane, if `getItemKey` starts returning other keys without being replaced, a resize only checks the keys of the resized rows. `resizeItem` now ignores an index that is not an integer, such as `1.5`.
