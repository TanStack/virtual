---
'@tanstack/virtual-core': patch
---

Keep the fast ResizeObserver batch path when `shouldAdjustScrollPositionOnItemSizeChange` is set, instead of rebuilding the layout for every entry.
