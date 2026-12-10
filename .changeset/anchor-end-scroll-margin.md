---
'@tanstack/virtual-core': patch
---

Keep the reading anchor when `scrollMargin` changes under `anchorTo: 'end'` where the browser does not anchor scrolling itself (Safari, or `overflow-anchor: none`). Where it does (Chromium, Firefox), a `paddingStart` change or a prepend in the same update no longer shifts the rows by the margin change a second time.
