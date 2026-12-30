---
'@tanstack/solid-virtual': patch
---

Fix rows staying at a shifted position in Safari and on iOS. When a row above the viewport changed size during a scroll gesture, the Solid store wrote the temporary shift into the virtualizer's cached items, so rows kept a gap or an overlap after the gesture ended.
