---
'@tanstack/angular-virtual': patch
---

Prevent recursive `NG0101` (`ApplicationRef.tick is called recursively`) errors by running the scheduled `ApplicationRef.tick()` DOM flush inside `NgZone`.
