---
'@tanstack/angular-virtual': patch
---

Track `isAtEnd()` and `getDistanceFromEnd()` in Angular `computed()` and `effect()`, so they update as the list scrolls instead of keeping their first value.
