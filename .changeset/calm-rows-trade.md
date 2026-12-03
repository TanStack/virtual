---
'@tanstack/virtual-core': patch
---

Keep observing an element that `measureElement` receives under a new key. When rendered rows were reordered and a DOM node came back with another row's index (or `getItemKey` returned a different key for its index), the node could be unobserved while still mounted, so later size changes never reached the virtualizer and its key kept the other row's size. The node is now moved to its new key and re-observed, so the `ResizeObserver` reports its size for that key.
