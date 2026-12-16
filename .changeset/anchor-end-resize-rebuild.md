---
'@tanstack/virtual-core': patch
---

With `anchorTo: 'end'`, stop rebuilding the whole layout for every resized row in a single-lane list. A resize now reads the at-end state, the scroll correction and the row's current start from the pending resizes. A prepend that arrives before those resizes are built keeps the row at the scroll offset in place, also when `getItemKey` already returns the new keys.
