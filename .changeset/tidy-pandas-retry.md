---
'@tanstack/virtual-core': patch
---

Fix `memo` caching the dependencies of a computation that threw, which made the next call return the stale result instead of retrying.
