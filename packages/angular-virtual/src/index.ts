import {
  ApplicationRef,
  DestroyRef,
  Injector,
  afterRenderEffect,
  assertInInjectionContext,
  computed,
  inject,
  linkedSignal,
  runInInjectionContext,
  untracked,
} from '@angular/core'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  windowScroll,
} from '@tanstack/virtual-core'
import { signalProxy } from './proxy'
import type { ElementRef } from '@angular/core'
import type {
  Key,
  PartialKeys,
  VirtualizerOptions,
} from '@tanstack/virtual-core'
import type { AngularVirtualizer } from './types'

export * from '@tanstack/virtual-core'
export * from './types'

export type AngularVirtualizerOptions<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
> = VirtualizerOptions<TScrollElement, TItemElement, TKey> & {
  /**
   * Whether to flush the DOM using `ApplicationRef.tick()`
   * @default true
   * */
  useApplicationRefTick?: boolean
}

export type AngularExtensionOptions = {
  /**
   * The injector to use for the virtualizer.
   * @default inject(Injector)
   */
  injector?: Injector
}

// Flush CD after virtual-core updates so template bindings hit the DOM
// before the next frame's scroll reconciliation reads `scrollHeight`.
function injectScheduleDomFlushViaAppRefTick() {
  const appRef = inject(ApplicationRef)
  const destroyRef = inject(DestroyRef)
  let hostDestroyed = false
  destroyRef.onDestroy(() => {
    hostDestroyed = true
  })
  let domFlushQueued = false

  return () => {
    if (domFlushQueued) return
    domFlushQueued = true
    queueMicrotask(() => {
      domFlushQueued = false
      if (hostDestroyed) return
      appRef.tick()
    })
  }
}

function injectVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: () => AngularVirtualizerOptions<TScrollElement, TItemElement, TKey>,
  extensions: AngularExtensionOptions = {},
) {
  let injector = extensions.injector
  if (!injector) {
    assertInInjectionContext(injectVirtualizerBase)
    injector = inject(Injector)
  }

  return runInInjectionContext(injector, () => {
    const scheduleDomFlush = injectScheduleDomFlushViaAppRefTick()

    const resolvedOptions = computed<
      VirtualizerOptions<TScrollElement, TItemElement, TKey>
    >(() => {
      const { useApplicationRefTick = true, ..._options } = options()
      return {
        ..._options,
        onChange: (instance, sync) => {
          reactiveVirtualizer.set(instance)
          if (useApplicationRefTick) {
            scheduleDomFlush()
          }
          _options.onChange?.(instance, sync)
        },
      }
    })

    // Assigned through the proxy, possibly before the instance exists.
    let shouldAdjust: Virtualizer<
      TScrollElement,
      TItemElement,
      TKey
    >['shouldAdjustScrollPositionOnItemSizeChange']
    let instance: Virtualizer<TScrollElement, TItemElement, TKey> | undefined

    // Computed here is used to lazily initialize the Virtualizer instance,
    // allowing it to be created after input/model signals are initialized.
    // Options are untracked to maintain a single instance of the Virtualizer.
    const lazyVirtualizer = computed(() => {
      instance = new Virtualizer(untracked(resolvedOptions))
      instance.shouldAdjustScrollPositionOnItemSizeChange = shouldAdjust
      return instance
    })

    // The reference in onChange is safe since computed signals are not evaluated eagerly.
    const reactiveVirtualizer = linkedSignal(
      () => {
        const virtualizer = lazyVirtualizer()
        // If setOptions does not call onChange, it's safe to call it here
        virtualizer.setOptions(resolvedOptions())
        return virtualizer
      },
      { equal: () => false },
    )

    afterRenderEffect((cleanup) => {
      cleanup(lazyVirtualizer()._didMount())
    })

    afterRenderEffect(() => {
      reactiveVirtualizer()._willUpdate()
    })

    return signalProxy(
      reactiveVirtualizer,
      // Methods that pass through: call on the instance without tracking the signal read
      [
        '_didMount',
        '_willUpdate',
        'calculateRange',
        'cancelScroll',
        'measure',
        'measureElement',
        'resizeItem',
        'scrollBy',
        'scrollToEnd',
        'scrollToIndex',
        'scrollToOffset',
        'setOptions',
      ],
      // Attributes that will be transformed to signals
      [
        'isScrolling',
        'measurementsCache',
        'options',
        'range',
        'scrollDirection',
        'scrollElement',
        'scrollOffset',
        'scrollRect',
      ],
      // Methods that will be tracked to the virtualizer signal
      [
        'getDistanceFromEnd',
        'getOffsetForAlignment',
        'getOffsetForIndex',
        'getVirtualIndexes',
        'getVirtualItemForOffset',
        'indexFromElement',
        'isAtEnd',
      ],
      // Zero-arg methods exposed as computed signals
      ['getTotalSize', 'getVirtualItems'],
      // The rest is passed as is, and can be accessed or called before initialization
      // Assignments: only this documented instance property is writable. It is
      // held above, so it can be assigned before the instance is created.
      (property, value) => {
        if (property !== 'shouldAdjustScrollPositionOnItemSizeChange') {
          return false
        }
        shouldAdjust = value as typeof shouldAdjust
        if (instance)
          instance.shouldAdjustScrollPositionOnItemSizeChange = shouldAdjust
        return true
      },
    ) as unknown as AngularVirtualizer<TScrollElement, TItemElement, TKey>
  })
}

export function injectVirtualizer<
  TScrollElement extends Element,
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: () => PartialKeys<
    Omit<
      AngularVirtualizerOptions<TScrollElement, TItemElement, TKey>,
      'getScrollElement'
    >,
    'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
  > & {
    scrollElement: ElementRef<TScrollElement> | TScrollElement | undefined
  },
  extensions?: AngularExtensionOptions,
): AngularVirtualizer<TScrollElement, TItemElement, TKey> {
  return injectVirtualizerBase<TScrollElement, TItemElement, TKey>(() => {
    const _options = options()
    return {
      observeElementRect: observeElementRect,
      observeElementOffset: observeElementOffset,
      scrollToFn: elementScroll,
      getScrollElement: () => {
        const elementOrRef = _options.scrollElement
        return (
          (isElementRef(elementOrRef)
            ? elementOrRef.nativeElement
            : elementOrRef) ?? null
        )
      },
      ..._options,
    }
  }, extensions)
}

function isElementRef<T extends Element>(
  elementOrRef: ElementRef<T> | T | undefined,
): elementOrRef is ElementRef<T> {
  return elementOrRef != null && 'nativeElement' in elementOrRef
}

export function injectWindowVirtualizer<
  TItemElement extends Element,
  TKey extends Key = Key,
>(
  options: () => PartialKeys<
    AngularVirtualizerOptions<Window, TItemElement, TKey>,
    | 'getScrollElement'
    | 'observeElementRect'
    | 'observeElementOffset'
    | 'scrollToFn'
  >,
  extensions?: AngularExtensionOptions,
): AngularVirtualizer<Window, TItemElement, TKey> {
  return injectVirtualizerBase<Window, TItemElement, TKey>(() => {
    const resolvedOptions = options()
    return {
      getScrollElement: () => (typeof document !== 'undefined' ? window : null),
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
  }, extensions)
}
