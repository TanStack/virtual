---
'@tanstack/virtual-core': patch
---

Make scroll corrections from virtualizers that share one scroll element add up, including corrections held during wheel or touch input. A second virtualizer no longer undoes a correction the first one made before its scroll event arrived. A single virtualizer writes the same as before.
