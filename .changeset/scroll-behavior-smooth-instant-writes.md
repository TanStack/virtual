---
'@tanstack/virtual-core': patch
---

Ensure internal maintenance scroll writes and instant `reconcileScroll` writes pass `behavior: 'instant'` instead of obeying CSS `scroll-behavior: smooth`
