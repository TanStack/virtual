import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  windowScroll,
} from '@tanstack/virtual-core'
import { tick } from 'svelte'
import { derived, writable } from 'svelte/store'
import type {
  Key,
  PartialKeys,
  VirtualizerOptions,
} from '@tanstack/virtual-core'
import type { Readable, Writable } from 'svelte/store'

export * from '@tanstack/virtual-core'

export type SvelteVirtualizer<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
> = Omit<Virtualizer<TScrollElement, TItemElement, TKey>, 'setOptions'> & {
  setOptions: (
    options: Partial<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
  ) => void
}

function createVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  initialOptions: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
): Readable<SvelteVirtualizer<TScrollElement, TItemElement, TKey>> {
  const virtualizer = new Virtualizer(initialOptions)
  const originalSetOptions = virtualizer.setOptions
  let onChange = initialOptions.onChange
  // The caller's options, without the defaults core merges in: passing those
  // back would make an omitted `initialOffset` look explicit to core.
  let currentOptions = initialOptions
  let subscribed = false

  // eslint-disable-next-line prefer-const
  let virtualizerWritable: Writable<
    Virtualizer<TScrollElement, TItemElement, TKey>
  >

  const updateStore = () => {
    virtualizerWritable.set(virtualizer)
    // After Svelte has updated the DOM: `bind:this` may assign the scroll
    // element only then, and a scroll write made before it is clamped to the
    // old height of the list.
    tick().then(() => {
      const { options } = virtualizer
      if (subscribed && options.enabled && options.getScrollElement()) {
        virtualizer._willUpdate()
      }
    })
  }

  const setOptions = (
    options: Partial<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
  ) => {
    const resolvedOptions = {
      ...currentOptions,
      onChange,
      ...options,
    }
    currentOptions = resolvedOptions
    onChange = resolvedOptions.onChange
    originalSetOptions({
      ...resolvedOptions,
      onChange: (
        instance: Virtualizer<TScrollElement, TItemElement, TKey>,
        sync: boolean,
      ) => {
        updateStore()
        resolvedOptions.onChange?.(instance, sync)
      },
    })
    virtualizer._willUpdate()
    // Force store update in case the range didn't change (e.g. count increased
    // but scroll position stayed the same). Without this, the store only
    // updates when onChange fires (on range change), so changes like a new
    // count that don't shift the visible range would not trigger a re-render.
    updateStore()
  }

  virtualizerWritable = writable(virtualizer, () => {
    subscribed = true
    setOptions({})
    const cleanup = virtualizer._didMount()
    return () => {
      subscribed = false
      cleanup()
    }
  })

  return derived(virtualizerWritable, (instance) =>
    Object.assign(instance, { setOptions }),
  )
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
): Readable<SvelteVirtualizer<TScrollElement, TItemElement, TKey>> {
  return createVirtualizerBase<TScrollElement, TItemElement, TKey>({
    observeElementRect: observeElementRect,
    observeElementOffset: observeElementOffset,
    scrollToFn: elementScroll,
    ...options,
  })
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
): Readable<SvelteVirtualizer<Window, TItemElement, TKey>> {
  return createVirtualizerBase<Window, TItemElement, TKey>({
    getScrollElement: () => (typeof document !== 'undefined' ? window : null),
    observeElementRect: observeWindowRect,
    observeElementOffset: observeWindowOffset,
    scrollToFn: windowScroll,
    initialOffset: (instance) =>
      typeof document !== 'undefined'
        ? instance.options.horizontal
          ? window.scrollX * (instance.options.isRtl ? -1 : 1)
          : window.scrollY
        : 0,
    ...options,
  })
}
