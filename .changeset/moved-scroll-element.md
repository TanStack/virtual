---
'@tanstack/virtual-core': patch
---

Render the rows at the top when a scroll element moves in the DOM, for example when React reorders keyed lists. The browser puts a moved element back at 0 without a scroll event, so the list stayed blank until the next scroll. Lists with `anchorTo: 'end'` are unchanged.
