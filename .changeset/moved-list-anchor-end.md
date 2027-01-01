---
'@tanstack/virtual-core': patch
---

Handle silent DOM-move resets to 0 for `anchorTo: 'end'` lists: scroll back to the end when the list was at the end so it keeps following appends, and render from 0 when the user was reading history. Pending prepend anchors and follow-on-append updates in the same commit are left untouched.
