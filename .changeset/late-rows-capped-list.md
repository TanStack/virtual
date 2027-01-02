---
'@tanstack/react-virtual': patch
---

With `directDomUpdates`, a row that mounts outside the current range, without a render of the component that owns the list, now lands in line with the other rows while a scroll correction is held or the list is longer than `maxScrollSize`.
