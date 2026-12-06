---
'@tanstack/virtual-core': patch
---

Restore each item's lane from `initialMeasurementsCache` when `lanes` is above 1. Only the sizes were restored, so in the default `laneAssignmentMode: 'estimate'` the lanes were picked again from the measured sizes, and a `takeSnapshot()` restored into a different layout than the one it was taken from.
