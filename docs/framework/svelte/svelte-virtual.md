---
title: Svelte Virtual
---

The `@tanstack/svelte-virtual` adapter is a wrapper around the core virtual logic.

Both functions return a readable Svelte store. In a component, use `$virtualizer.getVirtualItems()` to read the rows from a store named `virtualizer`.

When the last subscriber unsubscribes, the virtualizer stops observing scroll and resize events. Calling `setOptions` on the instance still updates its options. Observation resumes with those options when the store gets a new subscriber.

## `createVirtualizer`

```tsx
function createVirtualizer<
  TScrollElement extends Element,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: PartialKeys<
    VirtualizerOptions<TScrollElement, TItemElement, TKey>,
    'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
  >,
): Readable<SvelteVirtualizer<TScrollElement, TItemElement, TKey>>
```

The virtualizer uses an HTML element as its scroll element.

## `createWindowVirtualizer`

```tsx
function createWindowVirtualizer<
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: PartialKeys<
    VirtualizerOptions<Window, TItemElement, TKey>,
    | 'getScrollElement'
    | 'observeElementRect'
    | 'observeElementOffset'
    | 'scrollToFn'
  >,
): Readable<SvelteVirtualizer<Window, TItemElement, TKey>>
```

The virtualizer uses the window as its scroll element.
