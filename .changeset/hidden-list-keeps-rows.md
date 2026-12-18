---
'@tanstack/virtual-core': patch
---

Keep the rendered rows while `useCachedMeasurements` is on and the list is hidden with `display: none`. The scroll element reported a size of 0, which unmounted every row, so the list rendered again when it showed.
