---
'@tanstack/virtual-core': patch
---

Record the size of an item measured at exactly its estimate. It was only cached when it differed from the estimate, so a later resize of that item was handled as its first measurement: an item spanning the top of the viewport moved the scroll position by its growth, and the synchronous `measureElement` path read the DOM size again on every render.
