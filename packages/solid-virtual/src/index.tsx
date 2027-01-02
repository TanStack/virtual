import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  windowScroll,
} from '@tanstack/virtual-core'

import {
  createComputed,
  createSignal,
  mergeProps,
  onCleanup,
  onMount,
} from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import type {
  Key,
  PartialKeys,
  VirtualizerOptions,
} from '@tanstack/virtual-core'

export * from '@tanstack/virtual-core'

function createVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
): Virtualizer<TScrollElement, TItemElement, TKey> {
  const resolvedOptions: VirtualizerOptions<
    TScrollElement,
    TItemElement,
    TKey
  > = mergeProps(options)

  const instance = new Virtualizer<TScrollElement, TItemElement, TKey>(
    resolvedOptions,
  )

  // `reconcile` writes into the objects the store holds, and core returns its
  // cached items, so the store gets copies.
  const copyVirtualItems = () =>
    instance.getVirtualItems().map((item) => ({ ...item }))

  const [virtualItems, setVirtualItems] = createStore(copyVirtualItems())
  const [totalSize, setTotalSize] = createSignal(instance.getTotalSize())

  const handler = {
    get(
      target: Virtualizer<TScrollElement, TItemElement, TKey>,
      prop: keyof Virtualizer<TScrollElement, TItemElement, TKey>,
    ) {
      switch (prop) {
        case 'getVirtualItems':
          return () => virtualItems
        case 'getTotalSize':
          return () => totalSize()
        default:
          return Reflect.get(target, prop)
      }
    },
  }

  const virtualizer = new Proxy(instance, handler)
  virtualizer.setOptions(resolvedOptions)

  // Not in `onMount`: the computation below can attach the scroll element
  // before that, and `onMount` never runs for a component that is disposed
  // while it waits in a Suspense. In a computation of its own, because a
  // component has none in production: its cleanups would run as soon as a
  // transition away from it starts, with the list still on the page.
  let disposed = false
  createComputed(() => {
    const cleanup = virtualizer._didMount()
    onCleanup(() => {
      disposed = true
      cleanup()
    })
  })

  // Nothing attaches again after the cleanup: Solid still runs `onMount` for
  // a component that is disposed during the transition to it, and the app can
  // call `measure` late.
  const willUpdate = () => {
    if (!disposed) virtualizer._willUpdate()
  }
  onMount(willUpdate)

  createComputed(() => {
    virtualizer.setOptions(
      mergeProps(resolvedOptions, options, {
        onChange: (
          instance: Virtualizer<TScrollElement, TItemElement, TKey>,
          sync: boolean,
        ) => {
          willUpdate()
          setVirtualItems(
            reconcile(copyVirtualItems(), {
              key: 'index',
            }),
          )
          setTotalSize(instance.getTotalSize())
          options.onChange?.(instance, sync)
        },
      }),
    )
    virtualizer._willUpdate()
    setVirtualItems(reconcile(copyVirtualItems(), { key: 'index' }))
    setTotalSize(instance.getTotalSize())
  })

  return virtualizer
}

export function createVirtualizer<
  TScrollElement extends Element,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: PartialKeys<
    VirtualizerOptions<TScrollElement, TItemElement, TKey>,
    'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
  >,
): Virtualizer<TScrollElement, TItemElement, TKey> {
  return createVirtualizerBase<TScrollElement, TItemElement, TKey>(
    mergeProps(
      {
        observeElementRect: observeElementRect,
        observeElementOffset: observeElementOffset,
        scrollToFn: elementScroll,
      },
      options,
    ),
  )
}

export function createWindowVirtualizer<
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
): Virtualizer<Window, TItemElement, TKey> {
  return createVirtualizerBase<Window, TItemElement, TKey>(
    mergeProps(
      {
        getScrollElement: () =>
          typeof document !== 'undefined' ? window : null,
        observeElementRect: observeWindowRect,
        observeElementOffset: observeWindowOffset,
        scrollToFn: windowScroll,
        initialOffset: () =>
          typeof document !== 'undefined'
            ? options.horizontal
              ? window.scrollX * (options.isRtl ? -1 : 1)
              : window.scrollY
            : 0,
      },
      options,
    ),
  )
}
