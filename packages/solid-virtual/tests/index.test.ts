import { expect, test } from 'vitest'
import {
  createEffect,
  createRenderEffect,
  createRoot,
  createSignal,
} from 'solid-js'

import { createVirtualizer } from '../src/index'

test('preserves measured sizes when reactive options change', () => {
  createRoot((dispose) => {
    const [count, setCount] = createSignal(2)
    const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      get count() {
        return count()
      },
      getScrollElement: () => null,
      estimateSize: () => 60,
      initialRect: { width: 800, height: 600 },
    })

    expect(virtualizer.getTotalSize()).toBe(120)
    virtualizer.resizeItem(0, 100)
    expect(virtualizer.getTotalSize()).toBe(160)

    setCount(3)

    expect(virtualizer.itemSizeCache.get(0)).toBe(100)
    expect(virtualizer.getTotalSize()).toBe(220)
    dispose()
  })
})

test('keeps the position when items are prepended at the end', () => {
  const [items, setItems] = createSignal(
    Array.from({ length: 10 }, (_, i) => i),
  )
  // Ten 50px rows in a 200px element, scrolled to the end.
  let height = 500
  let scrollTop = 300
  const element = document.createElement('div')
  Object.defineProperties(element, {
    clientHeight: { value: 200 },
    scrollHeight: { get: () => height },
    scrollTop: {
      get: () => scrollTop,
      // The browser clamps a write to the current height.
      set: (top: number) => {
        scrollTop = Math.min(top, height - 200)
      },
    },
  })

  const dispose = createRoot((disposeRoot) => {
    const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      get count() {
        return items().length
      },
      get getItemKey() {
        const keys = items()
        return (index: number) => keys[index]!
      },
      getScrollElement: () => element,
      estimateSize: () => 50,
      anchorTo: 'end',
      observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
      scrollToFn: (offset) => {
        element.scrollTop = offset
      },
    })
    createRenderEffect(() => {
      height = virtualizer.getTotalSize()
    })
    return disposeRoot
  })
  setItems([-4, -3, -2, -1, ...items()])

  expect(element.scrollTop).toBe(500)
  dispose()
})

test.each([
  ['scrollToIndex', [5, { align: 'start' }], 250],
  ['scrollToOffset', [250], 250],
  ['scrollToEnd', [], 300],
  ['scrollBy', [250], 250],
] as const)(
  '%s works in an effect on the change that enables the list',
  (method, args, offset) => {
    const [enabled, setEnabled] = createSignal(false)
    const element = document.createElement('div')
    Object.defineProperties(element, {
      clientHeight: { value: 200 },
      scrollHeight: { value: 500 },
    })

    const dispose = createRoot((disposeRoot) => {
      const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
        count: 10,
        get enabled() {
          return enabled()
        },
        getScrollElement: () => element,
        estimateSize: () => 50,
        observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
        scrollToFn: (top) => {
          element.scrollTop = top
        },
      })
      createEffect(() => {
        if (enabled()) (virtualizer[method] as (...a: any) => void)(...args)
      })
      return disposeRoot
    })

    setEnabled(true)

    expect(element.scrollTop).toBe(offset)
    dispose()
  },
)
