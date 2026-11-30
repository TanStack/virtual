---
'@tanstack/virtual-core': patch
---

Fix the ResizeObserver loop error when a list shrinks in a framework that renders in a microtask, such as Vue: a row that the framework detaches right after it clears the row's ref is now unobserved before the browser delivers again.
