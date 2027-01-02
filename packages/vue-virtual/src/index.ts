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
  computed,
  onScopeDispose,
  shallowRef,
  triggerRef,
  unref,
  watch,
} from 'vue'
import type {
  Key,
  PartialKeys,
  VirtualizerOptions,
} from '@tanstack/virtual-core'
import type { Ref } from 'vue'

export * from '@tanstack/virtual-core'

type MaybeRef<T> = T | Ref<T>

function useVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: MaybeRef<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
): Ref<Virtualizer<TScrollElement, TItemElement, TKey>> {
  const virtualizer = new Virtualizer(unref(options))
  const state = shallowRef(virtualizer)

  let updatePending = false
  const pendingScrolls: Array<{
    run: () => void
    onSettled?: (reached: boolean) => void
  }> = []

  // Not `state`: a watcher of the list that scrolls would run again and again.
  const scrollQueued = shallowRef()

  // The waiting scrolls run first so all scrolls keep their order.
  const flush = () => {
    virtualizer._willUpdate()
    pendingScrolls.splice(0).forEach(({ run }) => run())
  }

  // A watcher of the app can scroll before the render. A list without a scroll
  // element is not drawn yet, so the scroll waits.
  const methods = [
    'scrollToIndex',
    'scrollToOffset',
    'scrollToEnd',
    'scrollBy',
  ] as const
  for (const method of methods) {
    const scroll = virtualizer[method] as (...args: Array<any>) => void
    virtualizer[method] = (...args: Array<any>) => {
      if (updatePending && !virtualizer.scrollElement) {
        pendingScrolls.push({
          run: () => scroll(...args),
          onSettled: args[args.length - 1]?.onSettled,
        })
        triggerRef(scrollQueued)
        return
      }
      if (updatePending) flush()
      scroll(...args)
    }
  }

  // Dropped and not run: the list can have its scroll element by now.
  const dropPendingScrolls = () => {
    pendingScrolls.splice(0).forEach(({ onSettled }) => {
      if (onSettled) queueMicrotask(() => onSettled(false))
    })
  }

  const cancelScroll = virtualizer.cancelScroll
  virtualizer.cancelScroll = () => {
    dropPendingScrolls()
    cancelScroll()
  }

  const cleanup = virtualizer._didMount()

  watch(
    () => unref(options).getScrollElement(),
    () => {
      virtualizer._willUpdate()
    },
    {
      immediate: true,
    },
  )

  watch(
    () => unref(options),
    (options) => {
      virtualizer.setOptions({
        ...options,
        onChange: (instance, sync) => {
          triggerRef(state)
          options.onChange?.(instance, sync)
        },
      })

      updatePending = true
      triggerRef(state)
    },
    {
      immediate: true,
    },
  )

  // After the render: a scroll write made before it is clamped to the old
  // height of the list.
  watch(
    [state, scrollQueued],
    () => {
      updatePending = false
      flush()
    },
    {
      flush: 'post',
    },
  )

  onScopeDispose(() => {
    updatePending = false
    dropPendingScrolls()
    cleanup()
  })

  return state
}

export function useVirtualizer<
  TScrollElement extends Element,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: MaybeRef<
    PartialKeys<
      VirtualizerOptions<TScrollElement, TItemElement, TKey>,
      'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
    >
  >,
): Ref<Virtualizer<TScrollElement, TItemElement, TKey>> {
  return useVirtualizerBase<TScrollElement, TItemElement, TKey>(
    computed(() => ({
      observeElementRect: observeElementRect,
      observeElementOffset: observeElementOffset,
      scrollToFn: elementScroll,
      ...unref(options),
    })),
  )
}

export function useWindowVirtualizer<
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: MaybeRef<
    PartialKeys<
      VirtualizerOptions<Window, TItemElement, TKey>,
      | 'observeElementRect'
      | 'observeElementOffset'
      | 'scrollToFn'
      | 'getScrollElement'
    >
  >,
): Ref<Virtualizer<Window, TItemElement, TKey>> {
  return useVirtualizerBase<Window, TItemElement, TKey>(
    computed(() => {
      const resolvedOptions = unref(options)
      return {
        getScrollElement: () =>
          typeof document !== 'undefined' ? window : null,
        observeElementRect: observeWindowRect,
        observeElementOffset: observeWindowOffset,
        scrollToFn: windowScroll,
        initialOffset: () =>
          typeof document !== 'undefined'
            ? resolvedOptions.horizontal
              ? window.scrollX * (resolvedOptions.isRtl ? -1 : 1)
              : window.scrollY
            : 0,
        ...resolvedOptions,
      }
    }),
  )
}
