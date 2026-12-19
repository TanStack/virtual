---
title: Solid Virtual
---

The `@tanstack/solid-virtual` adapter is a wrapper around the core virtual logic.

## `createVirtualizer`

```tsx
function createVirtualizer<TScrollElement, TItemElement = unknown>(
  options: PartialKeys<
    VirtualizerOptions<TScrollElement, TItemElement>,
    'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
  >,
): Virtualizer<TScrollElement, TItemElement>
```

This function returns a standard `Virtualizer` instance configured to work with an HTML element as the scrollElement.

## `createWindowVirtualizer`

```tsx
function createWindowVirtualizer<TItemElement = unknown>(
  options: PartialKeys<
    VirtualizerOptions<Window, TItemElement>,
    | 'getScrollElement'
    | 'observeElementRect'
    | 'observeElementOffset'
    | 'scrollToFn'
  >,
): Virtualizer<Window, TItemElement>
```

This function returns a window-based `Virtualizer` instance configured to work with the window as the scrollElement.

## Reactive options

The virtualizer reads its options inside a Solid computation, so it updates when a signal that an option reads changes. Pass reactive values as getters:

```tsx
const [count, setCount] = createSignal(100)

const virtualizer = createVirtualizer({
  get count() {
    return count()
  },
  getScrollElement: () => parentRef,
  estimateSize: () => 35,
})
```

`count: count()` reads the signal only once, when the virtualizer is created, so later changes to `count` don't update the list.

A getter applies the new option value, but it doesn't recalculate item sizes the virtualizer already has. When `estimateSize` changes, call `virtualizer.measure({ keepMeasured: true })`. When the real sizes change, call `virtualizer.measure()`. A mounted row whose size didn't change then keeps the estimate until it renders again. See [`measure`](../../api/virtualizer#measure).
