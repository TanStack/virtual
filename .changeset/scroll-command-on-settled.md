---
'@tanstack/virtual-core': minor
'@tanstack/marko-virtual': minor
---

Add an `onSettled` option to `scrollToOffset`, `scrollToIndex`, `scrollBy` and `scrollToEnd`. It is called once when that command is over, with `true` when the virtualizer arrived at the target and `false` when the user scrolled, another command replaced it, `cancelScroll()` was called, the scroll element went away or the target was never reached.

A `scrollToEnd` made on an empty list now goes to the end of rows that arrive before it is over, where it used to stay at the top. A scroll command started from `onChange` during another command's final write is no longer dropped along with it.

The Marko tags pass it through, accept it on `scrollToEnd`, and report `false` for a command issued before the virtualizer exists.
