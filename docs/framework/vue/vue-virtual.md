---
title: Vue Virtual
---

The `@tanstack/vue-virtual` adapter is a wrapper around the core virtual logic.

Both composables accept options as a plain object or a Vue ref (`MaybeRef<T> = T | Ref<T>`). They return a ref, so use `virtualizer.value.getVirtualItems()` in script. Vue unwraps top-level refs in templates.

## `useVirtualizer`

```tsx
function useVirtualizer<
  TScrollElement extends Element,
  TItemElement extends Element,
>(
  options: MaybeRef<
    PartialKeys<
      VirtualizerOptions<TScrollElement, TItemElement>,
      'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
    >
  >,
): Ref<Virtualizer<TScrollElement, TItemElement>>
```

The virtualizer uses an HTML element as its scroll element.

## `useWindowVirtualizer`

```tsx
function useWindowVirtualizer<TItemElement extends Element>(
  options: MaybeRef<
    PartialKeys<
      VirtualizerOptions<Window, TItemElement>,
      | 'observeElementRect'
      | 'observeElementOffset'
      | 'scrollToFn'
      | 'getScrollElement'
    >
  >,
): Ref<Virtualizer<Window, TItemElement>>
```

The virtualizer uses the window as its scroll element.
