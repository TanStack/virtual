---
'@tanstack/virtual-core': patch
---

Make scroll corrections from virtualizers that share one scroll element add up, including corrections held during wheel or touch input. Each correction is now written on top of where the element is, so a second virtualizer no longer undoes a correction the first one made in the same frame. A shared scroll element needs `overflow-anchor: none`, or the browser's scroll anchoring moves the rows a second time.
