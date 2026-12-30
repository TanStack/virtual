---
'@tanstack/virtual-core': patch
---

Make lists with `lanes > 1` much faster to mount and rebuild. Like a single lane, they now keep positions, sizes and lanes in typed arrays and build a `VirtualItem` only when it is read. With `laneAssignmentMode: 'estimate'`, a resize now moves only the later items in the same lane instead of laying out every following item again. Scrolling also reads the typed arrays directly, with one lane or several.
