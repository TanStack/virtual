---
'@tanstack/vue-virtual': patch
---

Fix scroll commands being lost when a watcher calls them on the same change that sets `enabled` to `true`. They now also work in `onMounted` for element lists
