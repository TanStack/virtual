---
'@tanstack/angular-virtual': patch
---

Prevent `NG0600` (`Writing to signals is not allowed in a computed`) when measurement-affecting options or dynamic item sizes change while Angular `computed()` / `effect()` readers access `getVirtualItems()` or `getTotalSize()`.
