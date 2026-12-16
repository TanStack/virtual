---
'@tanstack/virtual-core': patch
---

Measure the rows a smooth scroll skipped on its way once it stops travelling. Before, rows still mounted when a smooth `scrollToIndex`, `scrollToOffset` or `scrollBy` ended kept their estimated size until they left the range.
