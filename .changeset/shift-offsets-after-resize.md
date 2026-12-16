---
'@tanstack/virtual-core': patch
---

Stop rebuilding every row after a resized one in a single-lane list. When only row sizes changed since the last layout, the stored offsets are shifted by the size changes, so a resize near the top of a long list no longer walks all rows after it (17 ms to under 1 ms per layout at 1M rows).
