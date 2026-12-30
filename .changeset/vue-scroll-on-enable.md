---
'@tanstack/vue-virtual': patch
---

Fix scroll commands being lost when a watcher calls them on the same change that sets `enabled` to `true`: `scrollToIndex` and `scrollToEnd` in a watcher, `scrollToOffset` and `scrollBy` with `flush: 'post'`
