---
'@tanstack/virtual-core': patch
---

Center `scrollToIndex(index, { align: 'center' })` in the area that `scrollPaddingStart` and `scrollPaddingEnd` leave free. It subtracted the whole `scrollPaddingStart` and ignored `scrollPaddingEnd`, so the item landed off center next to a sticky header or footer.
