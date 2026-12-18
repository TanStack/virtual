---
'@tanstack/virtual-core': patch
---

Start from the element's current position when a virtualizer with an `initialOffset` reattaches to the same scroll element after something else scrolled it, instead of writing its old offset back. This fixes window lists in React StrictMode jumping back to the previous page's scroll position after a Next.js navigation.
