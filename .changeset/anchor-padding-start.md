---
'@tanstack/virtual-core': patch
---

With `anchorTo: 'end'`, keep the reading position when only `paddingStart` changes. The item at the scroll offset is now anchored through the same path a prepend uses, so content above the items (for example a "Load earlier messages" header whose height changes) no longer shifts the reader.
