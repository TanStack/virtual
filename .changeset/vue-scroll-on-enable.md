---
'@tanstack/vue-virtual': patch
---

Fix `scrollToIndex`, `scrollToOffset`, `scrollToEnd` and `scrollBy` being lost when a watcher calls them on the same change that sets `enabled` to `true`
