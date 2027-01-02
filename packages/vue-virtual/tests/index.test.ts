import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  computed,
  createApp,
  effectScope,
  h,
  nextTick,
  shallowRef,
  watch,
} from 'vue'
import { useVirtualizer, useWindowVirtualizer } from '../src'
import type { EffectScope } from 'vue'
import type { Rect, VirtualizerOptions } from '../src'

describe('scroll element lifecycle', () => {
  let scope: EffectScope

  beforeEach(() => {
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
  })

  function setup<T extends HTMLElement | Window>(initialElement: T | null) {
    const scrollElement = shallowRef(initialElement)
    const cleanupRect = vi.fn()
    const cleanupOffset = vi.fn()
    const options = {
      count: 10,
      estimateSize: () => 50,
      getScrollElement: () => scrollElement.value,
      observeElementRect: vi.fn(() => cleanupRect),
      observeElementOffset: vi.fn(() => cleanupOffset),
      scrollToFn: vi.fn(),
    }

    return { scrollElement, cleanupRect, cleanupOffset, options }
  }

  test('attaches observers when an initially null element becomes available', async () => {
    const { scrollElement, options } = setup<HTMLElement>(null)
    const virtualizer = scope.run(() => useVirtualizer(options))!

    expect(virtualizer.value.scrollElement).toBeNull()
    expect(options.observeElementRect).not.toHaveBeenCalled()
    expect(options.observeElementOffset).not.toHaveBeenCalled()

    scrollElement.value = document.createElement('div')
    await nextTick()

    expect(virtualizer.value.scrollElement).toBe(scrollElement.value)
    expect(options.observeElementRect).toHaveBeenCalledTimes(1)
    expect(options.observeElementOffset).toHaveBeenCalledTimes(1)
  })

  test('cleans up observers when the element becomes null and reattaches later', async () => {
    const element = document.createElement('div')
    const { scrollElement, cleanupRect, cleanupOffset, options } =
      setup(element)
    const virtualizer = scope.run(() => useVirtualizer(options))!

    expect(virtualizer.value.scrollElement).toBe(element)

    scrollElement.value = null
    await nextTick()

    expect(cleanupRect).toHaveBeenCalledTimes(1)
    expect(cleanupOffset).toHaveBeenCalledTimes(1)
    expect(virtualizer.value.scrollElement).toBeNull()
    expect(virtualizer.value.targetWindow).toBeNull()

    scrollElement.value = element
    await nextTick()

    expect(virtualizer.value.scrollElement).toBe(element)
    expect(options.observeElementRect).toHaveBeenCalledTimes(2)
    expect(options.observeElementOffset).toHaveBeenCalledTimes(2)

    scope.stop()
    expect(cleanupRect).toHaveBeenCalledTimes(2)
    expect(cleanupOffset).toHaveBeenCalledTimes(2)
    expect(virtualizer.value.scrollElement).toBeNull()
  })

  test('cleans up observers on element replacement and scope disposal', async () => {
    const { scrollElement, cleanupRect, cleanupOffset, options } = setup(
      document.createElement('div'),
    )
    const virtualizer = scope.run(() => useVirtualizer(options))!

    scrollElement.value = document.createElement('div')
    await nextTick()

    expect(cleanupRect).toHaveBeenCalledTimes(1)
    expect(cleanupOffset).toHaveBeenCalledTimes(1)
    expect(virtualizer.value.scrollElement).toBe(scrollElement.value)
    expect(options.observeElementRect).toHaveBeenCalledTimes(2)
    expect(options.observeElementOffset).toHaveBeenCalledTimes(2)

    scope.stop()
    expect(cleanupRect).toHaveBeenCalledTimes(2)
    expect(cleanupOffset).toHaveBeenCalledTimes(2)
    expect(virtualizer.value.scrollElement).toBeNull()
  })

  test('cleans up window observers when the window getter becomes null', async () => {
    const { scrollElement, cleanupRect, cleanupOffset, options } =
      setup<Window>(window)
    const virtualizer = scope.run(() => useWindowVirtualizer(options))!

    expect(virtualizer.value.scrollElement).toBe(window)

    scrollElement.value = null
    await nextTick()

    expect(cleanupRect).toHaveBeenCalledTimes(1)
    expect(cleanupOffset).toHaveBeenCalledTimes(1)
    expect(virtualizer.value.scrollElement).toBeNull()

    scope.stop()
    expect(cleanupRect).toHaveBeenCalledTimes(1)
    expect(cleanupOffset).toHaveBeenCalledTimes(1)
  })
})

describe('updates after a render', () => {
  let unmount = () => {}

  afterEach(() => unmount())

  // Ten 50px rows in a 200px element, scrolled to the end.
  function mountList(
    listOptions: Partial<VirtualizerOptions<HTMLElement, Element>> = {},
    onSetup = () => {},
  ) {
    const items = shallowRef(Array.from({ length: 10 }, (_, i) => i))
    const scrollElement = shallowRef<HTMLElement | null>(null)
    let reportRect: (rect: Rect) => void = () => {}
    let virtualizer!: ReturnType<typeof useVirtualizer<HTMLElement, Element>>

    const app = createApp({
      setup() {
        virtualizer = useVirtualizer<HTMLElement, Element>(
          computed(() => {
            const keys = items.value
            return {
              count: keys.length,
              estimateSize: () => 50,
              getItemKey: (index: number) => keys[index]!,
              getScrollElement: () => scrollElement.value,
              observeElementRect: (_, cb) => {
                reportRect = cb
                cb({ width: 100, height: 200 })
              },
              ...listOptions,
            }
          }),
        )
        onSetup()
        return () =>
          h('div', { ref: scrollElement }, [
            h('div', {
              style: { height: `${virtualizer.value.getTotalSize()}px` },
            }),
          ])
      },
    })
    app.mount(document.createElement('div'))
    unmount = () => app.unmount()

    const element = scrollElement.value!
    const sizer = element.firstElementChild as HTMLElement
    Object.defineProperties(element, {
      clientHeight: { value: 200 },
      scrollHeight: { get: () => parseInt(sizer.style.height) },
    })

    return {
      items,
      element,
      virtualizer,
      reportRect: (rect: Rect) => reportRect(rect),
      scrollTo: (offset: number) => {
        element.scrollTop = offset
        element.dispatchEvent(new Event('scroll'))
      },
    }
  }

  test('scrolls in a watcher that enables a list with an initialOffset', async () => {
    const enabled = shallowRef(false)
    const { element, virtualizer } = mountList(
      {
        get enabled() {
          return enabled.value
        },
        initialOffset: 100,
        scrollToFn: (offset) => {
          const max = element.scrollHeight - element.clientHeight
          element.scrollTop = Math.min(offset, max)
        },
      },
      () => watch(enabled, () => virtualizer.value.scrollToOffset(250)),
    )
    await nextTick()

    enabled.value = true
    await nextTick()

    expect(element.scrollTop).toBe(250)
  })

  test('writes the offset of a prepend once the list has its new height', async () => {
    const writes: Array<{ offset: number; max: number }> = []
    const { items, element, scrollTo } = mountList({
      anchorTo: 'end',
      scrollToFn: (offset) => {
        writes.push({
          offset,
          max: element.scrollHeight - element.clientHeight,
        })
      },
    })
    await nextTick()
    scrollTo(300)
    await nextTick()
    writes.length = 0

    items.value = [-4, -3, -2, -1, ...items.value]
    await nextTick()

    expect(writes).toEqual([{ offset: 500, max: 500 }])
  })

  test('shows the first rows when a KeepAlive returns the element at the top', async () => {
    vi.useFakeTimers()
    try {
      const { element, virtualizer, reportRect, scrollTo } = mountList()
      await nextTick()
      scrollTo(300)
      vi.runAllTimers()
      await nextTick()
      expect(virtualizer.value.range?.startIndex).toBe(6)

      // KeepAlive takes the element out of the document and puts it back. The
      // browser resets its position without a scroll event.
      reportRect({ width: 0, height: 0 })
      await nextTick()
      element.scrollTop = 0
      reportRect({ width: 100, height: 200 })
      await nextTick()

      expect(virtualizer.value.range?.startIndex).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

test.each([
  ['scrollToIndex', [5, { align: 'start' }], 250],
  ['scrollToOffset', [250], 250],
  ['scrollToEnd', [], 300],
  ['scrollBy', [250], 250],
] as const)(
  '%s works in a watcher on the change that enables the list',
  async (method, args, offset) => {
    const enabled = shallowRef(false)
    const element = document.createElement('div')
    Object.defineProperties(element, {
      clientHeight: { value: 200 },
      scrollHeight: { value: 500 },
    })
    const scope = effectScope()

    try {
      scope.run(() => {
        const virtualizer = useVirtualizer<HTMLElement, Element>(
          computed(() => ({
            count: 10,
            enabled: enabled.value,
            getScrollElement: () => element,
            estimateSize: () => 50,
            observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
            scrollToFn: (top) => {
              element.scrollTop = top
            },
          })),
        )
        watch(
          enabled,
          () => {
            ;(virtualizer.value[method] as (...a: any) => void)(...args)
          },
          { flush: 'post' },
        )
      })

      enabled.value = true
      await nextTick()

      expect(element.scrollTop).toBe(offset)
    } finally {
      scope.stop()
    }
  },
)

test('a scroll command after the scope is disposed does not attach the list', () => {
  const observeElementOffset = vi.fn()
  const scope = effectScope()
  const virtualizer = scope.run(() =>
    useVirtualizer<HTMLElement, Element>({
      count: 10,
      getScrollElement: () => document.body,
      estimateSize: () => 50,
      observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
      observeElementOffset,
      scrollToFn: () => {},
    }),
  )!
  scope.stop()
  observeElementOffset.mockClear()

  virtualizer.value.scrollToOffset(100)

  expect(observeElementOffset).not.toHaveBeenCalled()
})

describe('a scroll that waits for the render', () => {
  function setup() {
    const enabled = shallowRef(false)
    const element = document.createElement('div')
    Object.defineProperties(element, {
      clientHeight: { value: 200 },
      scrollHeight: { value: 500 },
    })
    const onSettled = vi.fn()
    const scope = effectScope()
    const virtualizer = scope.run(() =>
      useVirtualizer<HTMLElement, Element>(
        computed(() => ({
          count: 10,
          enabled: enabled.value,
          getScrollElement: () => element,
          estimateSize: () => 50,
          observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
          scrollToFn: (top) => {
            element.scrollTop = top
          },
        })),
      ),
    )!
    const enableAndScroll = () => {
      enabled.value = true
      virtualizer.value.scrollToOffset(250, { onSettled })
    }
    return { element, virtualizer, scope, onSettled, enableAndScroll }
  }

  test('is cancelled by cancelScroll', async () => {
    const { element, virtualizer, scope, onSettled, enableAndScroll } = setup()

    enableAndScroll()
    virtualizer.value.cancelScroll()
    await nextTick()

    expect(element.scrollTop).toBe(0)
    expect(onSettled).toHaveBeenCalledExactlyOnceWith(false)
    scope.stop()
  })

  test.each([
    ['scrollToOffset', 100],
    ['scrollBy', 150],
  ] as const)('runs before a newer %s', async (method, expected) => {
    const element = shallowRef<HTMLElement | null>(null)
    const offsets: Array<number> = []
    const scope = effectScope()
    const virtualizer = scope.run(() =>
      useVirtualizer<HTMLElement, Element>({
        count: 10,
        getScrollElement: () => element.value,
        estimateSize: () => 50,
        scrollToFn: (offset) => offsets.push(offset),
      }),
    )!

    scope.run(() => watch(element, () => virtualizer.value[method](100)))

    virtualizer.value.scrollToOffset(50)
    element.value = Object.defineProperties(document.createElement('div'), {
      clientHeight: { value: 200 },
      scrollHeight: { value: 500 },
    })
    await nextTick()

    expect(offsets.at(-1)).toBe(expected)
    scope.stop()
  })

  test('runs in order with another one', async () => {
    const { element, virtualizer, scope, enableAndScroll } = setup()

    enableAndScroll()
    virtualizer.value.scrollBy(50)
    await nextTick()

    expect(element.scrollTop).toBe(300)
    scope.stop()
  })

  test('runs once when a watcher of the virtualizer scrolls', async () => {
    const { element, virtualizer, scope, enableAndScroll } = setup()
    const onScroll = vi.fn(() => virtualizer.value.scrollToOffset(250))
    scope.run(() => watch(virtualizer, onScroll))

    enableAndScroll()
    await nextTick()

    expect(element.scrollTop).toBe(250)
    expect(onScroll.mock.calls.length).toBeLessThan(5)
    scope.stop()
  })

  test('calls onSettled when the scope is disposed', async () => {
    const { element, scope, onSettled, enableAndScroll } = setup()
    element.scrollTop = 120

    enableAndScroll()
    scope.stop()
    await nextTick()

    expect(element.scrollTop).toBe(120)
    expect(onSettled).toHaveBeenCalledExactlyOnceWith(false)
  })
})

test('useWindowVirtualizer seeds a horizontal list from window.scrollX', () => {
  Object.defineProperties(window, {
    scrollX: { configurable: true, value: 300 },
    scrollY: { configurable: true, value: 1000 },
  })
  const scope = effectScope()
  try {
    const virtualizer = scope.run(() =>
      useWindowVirtualizer({
        count: 100,
        estimateSize: () => 50,
        horizontal: true,
      }),
    )!

    expect(virtualizer.value.getVirtualItems()[0]?.index).toBe(5)
    expect(virtualizer.value.scrollOffset).toBe(300)
  } finally {
    scope.stop()
    Object.defineProperties(window, {
      scrollX: { configurable: true, value: 0 },
      scrollY: { configurable: true, value: 0 },
    })
  }
})
