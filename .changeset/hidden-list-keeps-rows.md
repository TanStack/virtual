---
'@tanstack/virtual-core': patch
---

Keep the rendered rows and their measured sizes while the list is hidden with `display: none`, for example in an inactive tab. The ResizeObserver reports 0x0 for a hidden element, which used to unmount every row and reset their sizes, so the list rendered and measured again when it showed.
