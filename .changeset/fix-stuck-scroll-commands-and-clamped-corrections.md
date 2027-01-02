---
'@tanstack/virtual-core': patch
---

Fix three stuck scroll command and correction cases:

- Allow `reconcileScroll` to rewrite `targetOffset` during `smoothFinishing` when an own adjustment write moved the element without moving the target (leaving external drags and animation frames untouched).
- Drop unreachable clamped correction retries on commit when the committed sizer already matches the current layout, preventing delayed jumps on later appends while preserving late-sizer retries (#1258).
- Flush waiting held corrections when `reconcileScroll` ends a command so a tap-triggered command that does not move the element (such as `scrollToEnd()` when already at the end on iOS) does not leave `_holdOffset` stranded after closing the touch tail.
