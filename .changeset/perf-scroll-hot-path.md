---
'@tanstack/virtual-core': patch
---

Make `getVirtualItems()` cheaper when scrolling changes the visible rows. With a single lane, items that are already built are now read directly instead of through the lazy measurements `Proxy`.
