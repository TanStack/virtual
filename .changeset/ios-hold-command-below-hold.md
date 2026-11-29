---
'@tanstack/virtual-core': patch
---

Fix a scroll command stopping short of a target near the top while a scroll correction is held (iOS touch, or a bounce). For example, `scrollToIndex(0)` right after a tap that grew a row above the viewport ended the size of that growth below the top. The held correction is now written first, then the command.
