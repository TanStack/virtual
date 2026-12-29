---
'@tanstack/virtual-core': patch
---

Fall back to `getBoundingClientRect()` in default `measureElement` when `offsetWidth`/`offsetHeight` are missing (such as on `SVGElement` and `MathMLElement`), preventing `undefined` sizes from poisoning `scrollOffset` to `NaN` and resetting scroll position to `0`.
