---
'@tanstack/virtual-core': patch
---

Skip synchronous measurement in `Virtualizer.measureElement` when using the default `measureElement` on elements without `offsetWidth`/`offsetHeight` (such as `SVGElement` and `MathMLElement`), letting `ResizeObserver` deliver the first layout-space size instead of reading `undefined` (`NaN` scroll reset) or a CSS-scaled bounding rect, while keeping the `getBoundingClientRect()` fallback in `measureElement` when `borderBoxSize` is unavailable.
