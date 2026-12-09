---
'@tanstack/virtual-core': patch
---

Fix `anchorTo: 'end'` moving the reader to prepended items when the item at the scroll offset is removed in the same update: the nearest previous item that is still listed now keeps its offset instead.
