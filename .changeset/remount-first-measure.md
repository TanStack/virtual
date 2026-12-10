---
'@tanstack/virtual-core': patch
---

Correct the scroll position for a row that changed size while it was out of the range. When such a row is rendered again, its first ResizeObserver report now counts as a first measurement, so a size change above the viewport is compensated also while scrolling backward, and the rows below it no longer jump.
