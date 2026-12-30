---
'@tanstack/angular-virtual': patch
---

Allow assigning `shouldAdjustScrollPositionOnItemSizeChange` on an Angular virtualizer, as the docs show. It threw a `TypeError` before. An assignment made before the instance exists, such as in a constructor whose options read a required input, is applied when the instance is created.
