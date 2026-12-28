---
'@tanstack/virtual-core': patch
---

Fix the ResizeObserver loop error while scrolling a list with measured rows in a framework that renders in a microtask, such as Vue: rows that such a render mounts are now observed from the next frame, as rows mounted by a synchronous render already were.
