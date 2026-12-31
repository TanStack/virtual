---
'@tanstack/virtual-core': patch
---

refactor(virtual-core): run the scroll writes that wait (a held correction, a clamped one, a queued command) from one place. No behaviour change.
