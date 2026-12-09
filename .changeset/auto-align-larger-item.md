---
'@tanstack/virtual-core': patch
---

`scrollToIndex` with `align: 'auto'` now shows the start of an item larger than the viewport, like `scrollIntoView({ block: 'nearest' })`, and doesn't move when the item already fills the viewport. Before, it aligned the end of the item to the bottom of the viewport, so its top was out of view.
