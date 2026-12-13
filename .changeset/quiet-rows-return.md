---
'@tanstack/react-virtual': patch
---

Fix a blank list after `enabled` is toggled off and on with `directDomUpdates`. The check that skips re-renders now compares the range with the last rendered one, also when new options changed that range.
