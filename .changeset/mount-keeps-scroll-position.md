---
'@tanstack/virtual-core': patch
'@tanstack/svelte-virtual': patch
---

Keep the scroll position when a virtualizer without an `initialOffset` mounts into a scroll element that is already scrolled, instead of writing 0 over it.
