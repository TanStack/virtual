---
'@tanstack/virtual-core': patch
---

With `anchorTo: 'end'`, keep the reading position when the item at the scroll offset is removed in the same update that changes the list's edges (for example a prepend that also merges rows next to the reader). The virtualizer now re-anchors on the nearest surviving neighbour, the items after the removed one first and then those before it, instead of skipping the adjustment.
