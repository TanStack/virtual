---
'@tanstack/virtual-core': minor
'@tanstack/react-virtual': minor
---

Add a store interface to the `Virtualizer` and a `useVirtualizerState` hook for React.

- `virtualizer.subscribe(listener)` registers any number of change listeners, and `virtualizer.getState()` returns a readonly `{ virtualItems, totalSize, range, isScrolling, scrollDirection }` snapshot that keeps its identity until a field changes.
- `useVirtualizerState(virtualizer, selector?, isEqual?)` subscribes to that state through `useSyncExternalStore`. Values read through it stay live under the React Compiler, which can otherwise memoise `virtualizer.getVirtualItems()` on the stable instance. It works with both `useVirtualizer` and `useWindowVirtualizer`.
- Unlike `getVirtualItems()`, reading `getState()` does not by itself count the range it returns as rendered. The adapter does that after each committed render.
- `sameVirtualItemKeys`, exported from `@tanstack/virtual-core`, compares `virtualItems` by `key`, `index` and `lane`. Pass it as `isEqual` to `useVirtualizerState` with `directDomUpdates` to skip re-renders when rows are only re-measured.
