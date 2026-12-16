---
'@tanstack/virtual-core': patch
---

Land `scrollToIndex` on its target when a size correction moves the element and not the target (a row in another lane, or corrections that cancel out at the target), instead of ending off target with `onSettled(false)`. A clamp retry recorded before the command retargets no longer writes over it.
