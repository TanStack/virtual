---
'@tanstack/virtual-core': patch
---

Don't write a held scroll correction when the app unmounts, disables the list or changes its scroll element in the `onChange` just before it. The write still called `scrollToFn`, without an element or on the new one, where it cancelled a smooth scroll.
