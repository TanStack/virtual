---
'@tanstack/virtual-core': patch
---

Fix a smooth `scrollToIndex` or `scrollToOffset` in WebKit stopping short of its target when rows are prepended or measured during wheel input while it travels. The held correction is now written when the wheel rests, and the scroll continues to its target.
