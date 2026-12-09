---
'@tanstack/virtual-core': patch
'@tanstack/react-virtual': patch
'@tanstack/vue-virtual': patch
'@tanstack/svelte-virtual': patch
'@tanstack/solid-virtual': patch
'@tanstack/lit-virtual': patch
'@tanstack/angular-virtual': patch
'@tanstack/marko-virtual': patch
---

Support `isRtl` on horizontal window virtualizers. In a `dir="rtl"` document `window.scrollX` is 0 at the start and negative towards the end, like an RTL element's `scrollLeft`, but the window was read and written as is: scrolling never advanced the range and `scrollToIndex`, `scrollToOffset` and `scrollBy` were clamped to the start. The window offset is now negated under `isRtl`, as for elements, and so is the `window.scrollX` the window virtualizers read for their default `initialOffset`.
