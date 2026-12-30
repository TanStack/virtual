import { expect, test } from 'vitest'
import { createRenderEffect, createRoot, createSignal } from 'solid-js'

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

test('writes the offset of a prepend once the list has its new height', () => {
  const [items, setItems] = createSignal(
    Array.from({ length: 10 }, (_, i) => i),
  )
  // Ten 50px rows in a 200px element, scrolled to the end.
  let height = 500
  const element = document.createElement('div')
  Object.defineProperties(element, {
    clientHeight: { value: 200 },
    scrollHeight: { get: () => height },
  })
  element.scrollTop = 300
  const writes: Array<{ offset: number; height: number }> = []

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
      scrollToFn: (offset) => writes.push({ offset, height }),
    })
    createRenderEffect(() => {
      height = virtualizer.getTotalSize()
    })
    return disposeRoot
  })
  writes.length = 0

  setItems([-4, -3, -2, -1, ...items()])

  expect(writes).toEqual([{ offset: 500, height: 700 }])
  dispose()
})
