---
'@tanstack/virtual-core': patch
---

Fix the ResizeObserver loop error when the scroll element shrinks in a framework that removes rows without clearing their refs, such as Solid: rows that a render detaches inside the scroll element's ResizeObserver delivery are now unobserved before the browser delivers again.
