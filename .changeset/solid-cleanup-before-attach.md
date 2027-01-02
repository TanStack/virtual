---
'@tanstack/solid-virtual': patch
---

Stop observing the scroll element when a component is disposed before it has mounted, for example while it waits in a `Suspense` or when its setup throws. A window list kept its listeners until the page was closed. A late `measure` call after the component is gone no longer attaches the list again either.
