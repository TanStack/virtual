---
'@tanstack/virtual-core': patch
---

fix(virtual-core): let an app unmount, disable the list or change its scroll element in `onChange` while the list attaches. It threw `Cannot use 'in' operator to search for 'addEventListener' in null` and left an observer behind.
