---
'@tanstack/virtual-core': minor
'@tanstack/react-virtual': minor
'@tanstack/vue-virtual': minor
'@tanstack/solid-virtual': minor
'@tanstack/svelte-virtual': minor
'@tanstack/angular-virtual': minor
'@tanstack/lit-virtual': minor
---

Add an optional `TKey` type parameter to `VirtualItem`, `VirtualizerOptions`, `Virtualizer` and the adapters, to narrow the type of `virtualItem.key`, for Vue's `key` or `@types/react` versions that don't accept `bigint` keys, eg. `useVirtualizer<HTMLDivElement, HTMLDivElement, string>(...)`. It's not inferred from `getItemKey`, so existing code keeps the default `Key` type.
