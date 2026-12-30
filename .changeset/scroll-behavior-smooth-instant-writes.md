---
'@tanstack/virtual-core': patch
---

Ensure internal maintenance scroll writes and instant `reconcileScroll` writes pass `behavior: 'instant'` to `scrollToFn` (including custom `scrollToFn` functions and wrappers around `elementScroll`/`windowScroll`) so CSS `scroll-behavior: smooth` does not animate them, while leaving direct `elementScroll`/`windowScroll` calls unchanged.
