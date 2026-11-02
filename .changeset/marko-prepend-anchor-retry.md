---
'@tanstack/virtual-core': patch
'@tanstack/marko-virtual': patch
---

Keep an end-anchored Marko list at the bottom when a prepend lands right after `scrollToEnd()`. The prepend's anchor write is made before Marko commits the grown sizer, so the browser clamped it to the old end; the Marko tags now retry that write once the new total size is rendered. Core also carries a retried write's target in the scroll offset until it is read back, so rows measured in the same commit are corrected from that target rather than from the clamped position.
