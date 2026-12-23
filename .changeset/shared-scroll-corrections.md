---
'@tanstack/virtual-core': minor
'@tanstack/marko-virtual': minor
---

Add `scrollAdjustmentMode`. With `'relative'`, the built-in `elementScroll` and `windowScroll` add a scroll correction to the element's current position, so the corrections of several virtualizers in one scroll element add up, including corrections held during wheel or touch input. The default `'absolute'` keeps the current behavior. Use `'relative'` with `overflow-anchor: none` on the scroll element.
