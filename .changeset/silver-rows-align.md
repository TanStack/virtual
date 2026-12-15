---
'@tanstack/virtual-core': patch
---

`scrollToIndex` with `align: 'auto'` lands where it would if the target's size had been known up front, when the target is measured during the scroll and grows past or shrinks into the viewport.
