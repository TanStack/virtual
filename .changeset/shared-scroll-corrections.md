---
'@tanstack/virtual-core': patch
---

Make scroll corrections from virtualizers that share one scroll element add up. Each correction is now written on top of where the element is, so a second virtualizer no longer undoes a correction the first one made in the same frame.
