---
'@tanstack/virtual-core': patch
---

Fix `anchorTo: 'end'` moving the reader to prepended items when the item at the scroll offset is removed in the same update: the next item that is still listed now keeps its place if it was on screen, and the previous one otherwise.
