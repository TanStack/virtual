---
'@tanstack/virtual-core': patch
---

fix(virtual-core): keep the ResizeObserver batch fast path in a multi-lane layout

In `laneAssignmentMode: 'estimate'` (the default), every lane is cached, so a resize moves only the later items of its own lane. A ResizeObserver batch now reads those shifted starts from the pending resizes, and no longer rebuilds the whole layout for each entry after the scroll moved.
