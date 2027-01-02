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
  // Bumped on every change so that methods reading live instance state
  // (`isAtEnd`, `getDistanceFromEnd`, `getVirtualIndexes`) can be tracked.
  const [version, bumpVersion] = createSignal<void>(undefined, {
    equals: false,
  })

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
        case 'isAtEnd':
        case 'getDistanceFromEnd':
        case 'getVirtualIndexes':
          return (...args: Array<any>) => {
            version()
            return (target[prop] as (...args: Array<any>) => unknown)(...args)
          }
        default:
          return Reflect.get(target, prop)
      }
    },
  }

  const virtualizer = new Proxy(instance, handler)
  virtualizer.setOptions(resolvedOptions)

  onMount(() => {
    const cleanup = virtualizer._didMount()
    virtualizer._willUpdate()
    onCleanup(cleanup)
  })

  createComputed(() => {
    virtualizer.setOptions(
      mergeProps(resolvedOptions, options, {
        onChange: (
          instance: Virtualizer<TScrollElement, TItemElement, TKey>,
          sync: boolean,
        ) => {
          instance._willUpdate()
          setVirtualItems(
            reconcile(copyVirtualItems(), {
              key: 'index',
            }),
          )
          setTotalSize(instance.getTotalSize())
          bumpVersion()
          options.onChange?.(instance, sync)
        },
      }),
    )
    virtualizer._willUpdate()
    setVirtualItems(reconcile(copyVirtualItems(), { key: 'index' }))
    setTotalSize(instance.getTotalSize())
    bumpVersion()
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
