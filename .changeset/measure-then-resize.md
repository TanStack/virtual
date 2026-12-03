---
'@tanstack/virtual-core': patch
---

Fix `resizeItem()` called after `measure()` and before the next layout read: it now measures against the cleared layout, so rows above it no longer keep their old sizes and a size equal to the cleared one is no longer dropped.
