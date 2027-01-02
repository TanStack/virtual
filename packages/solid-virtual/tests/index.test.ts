import { expect, test } from 'vitest'
import { createMemo, createRoot, createSignal } from 'solid-js'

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

test('tracks isAtEnd, getDistanceFromEnd and getVirtualIndexes in reactive computations', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  Object.defineProperty(container, 'scrollHeight', { value: 5000 })
  Object.defineProperty(container, 'clientHeight', { value: 200 })
  const scrollTo = (top: number) => {
    Object.defineProperty(container, 'scrollTop', {
      value: top,
      configurable: true,
    })
    container.dispatchEvent(new Event('scroll'))
  }

  let virtualizer!: ReturnType<
    typeof createVirtualizer<HTMLDivElement, HTMLDivElement>
  >
  const disposeVirtualizer = createRoot((dispose) => {
    virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      count: 100,
      getScrollElement: () => container,
      estimateSize: () => 50,
      initialRect: { width: 400, height: 200 },
      observeElementRect: (_, cb) => {
        cb({ width: 400, height: 200 })
        return () => {}
      },
    })
    return dispose
  })
  // let the virtualizer mount before the computations first read it
  await Promise.resolve()

  let isAtEnd!: () => boolean
  let distance!: () => number
  let indexes!: () => Array<number>
  const dispose = createRoot((dispose) => {
    isAtEnd = createMemo(() => virtualizer.isAtEnd())
    distance = createMemo(() => virtualizer.getDistanceFromEnd())
    indexes = createMemo(() => virtualizer.getVirtualIndexes())
    return dispose
  })

  expect(isAtEnd()).toBe(false)
  expect(distance()).toBe(4800)
  expect(indexes()[0]).toBe(0)

  scrollTo(4800)

  expect(isAtEnd()).toBe(true)
  expect(distance()).toBe(0)
  expect(indexes()[0]).toBeGreaterThan(0)
  dispose()
  disposeVirtualizer()
})
