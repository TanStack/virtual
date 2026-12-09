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
import type { PartialKeys, VirtualizerOptions } from '@tanstack/virtual-core'
import type { Readable, Writable } from 'svelte/store'

export * from '@tanstack/virtual-core'

export type SvelteVirtualizer<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
> = Omit<Virtualizer<TScrollElement, TItemElement>, 'setOptions'> & {
  setOptions: (
    options: Partial<VirtualizerOptions<TScrollElement, TItemElement>>,
  ) => void
}

function createVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
>(
  initialOptions: VirtualizerOptions<TScrollElement, TItemElement>,
): Readable<SvelteVirtualizer<TScrollElement, TItemElement>> {
  const virtualizer = new Virtualizer(initialOptions)
  const originalSetOptions = virtualizer.setOptions
  let onChange = initialOptions.onChange

  // eslint-disable-next-line prefer-const
  let virtualizerWritable: Writable<Virtualizer<TScrollElement, TItemElement>>

  const setOptions = (
    options: Partial<VirtualizerOptions<TScrollElement, TItemElement>>,
  ) => {
    const resolvedOptions = {
      ...virtualizer.options,
      onChange,
      ...options,
    }
    onChange = resolvedOptions.onChange
    originalSetOptions({
      ...resolvedOptions,
      onChange: (
        instance: Virtualizer<TScrollElement, TItemElement>,
        sync: boolean,
      ) => {
        virtualizerWritable.set(instance)
        resolvedOptions.onChange?.(instance, sync)
      },
    })
    virtualizer._willUpdate()
    // Force store update in case the range didn't change (e.g. count increased
    // but scroll position stayed the same). Without this, the store only
    // updates when onChange fires (on range change), so changes like a new
    // count that don't shift the visible range would not trigger a re-render.
    virtualizerWritable.set(virtualizer)
  }

  virtualizerWritable = writable(virtualizer, () => {
    setOptions({})
    let subscribed = true
    // The store is usually subscribed before `bind:this` assigns the scroll
    // element, so read it again once Svelte has updated the DOM.
    tick().then(() => {
      if (subscribed) virtualizer._willUpdate()
    })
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
>(
  options: PartialKeys<
    VirtualizerOptions<TScrollElement, TItemElement>,
    'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
  >,
): Readable<SvelteVirtualizer<TScrollElement, TItemElement>> {
  return createVirtualizerBase<TScrollElement, TItemElement>({
    observeElementRect: observeElementRect,
    observeElementOffset: observeElementOffset,
    scrollToFn: elementScroll,
    ...options,
  })
}

export function createWindowVirtualizer<TItemElement extends Element>(
  options: PartialKeys<
    VirtualizerOptions<Window, TItemElement>,
    | 'getScrollElement'
    | 'observeElementRect'
    | 'observeElementOffset'
    | 'scrollToFn'
  >,
): Readable<SvelteVirtualizer<Window, TItemElement>> {
  return createVirtualizerBase<Window, TItemElement>({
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
