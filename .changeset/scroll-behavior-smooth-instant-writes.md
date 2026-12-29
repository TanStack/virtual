---
'@tanstack/virtual-core': patch
---

Ensure internal maintenance scroll writes and instant `reconcileScroll` writes pass `behavior: 'instant'` when using the built-in `elementScroll` or `windowScroll` so CSS `scroll-behavior: smooth` does not animate them, while preserving custom `scrollToFn` callbacks and direct `elementScroll`/`windowScroll` calls.
