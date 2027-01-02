// @vitest-environment jsdom
import { tick } from 'svelte'
import { get } from 'svelte/store'
import { expect, test, vi } from 'vitest'
import { createVirtualizer } from '../src'

// Ten 50px rows in a 200px element, scrolled to the end.
function mountList(paddingEnd = 0) {
  let height = 500 + paddingEnd
  let scrollTop = height - 200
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
  const store = createVirtualizer<HTMLDivElement, Element>({
    count: 10,
    getItemKey: (index) => index,
    estimateSize: () => 50,
    getScrollElement: () => element,
    anchorTo: 'end',
    paddingEnd,
    observeElementRect: (_, cb) => cb({ width: 100, height: 200 }),
    scrollToFn: (offset, { adjustments = 0 }) => {
      element.scrollTop = offset + adjustments
    },
  })
  // Svelte updates the DOM later than the store.
  const unmount = store.subscribe((virtualizer) => {
    tick().then(() => {
      height = virtualizer.getTotalSize()
    })
  })
  return { element, virtualizer: get(store), unmount }
}

test('keeps the position when items are prepended at the end', async () => {
  const { element, virtualizer, unmount } = mountList()
  await tick()

  virtualizer.setOptions({ count: 14, getItemKey: (index) => index - 4 })
  await tick()

  expect(element.scrollTop).toBe(500)
  unmount()
})

test('stays at the end when the last item grows above paddingEnd', async () => {
  const { element, virtualizer, unmount } = mountList(50)
  await tick()

  virtualizer.resizeItem(9, 250)
  await tick()

  expect(element.scrollTop).toBe(550)
  unmount()
})

test('does not read the scroll element of a disabled list', async () => {
  const getScrollElement = vi.fn(() => null)
  const store = createVirtualizer<HTMLDivElement, Element>({
    count: 10,
    enabled: false,
    estimateSize: () => 50,
    getScrollElement,
  })
  const unsubscribe = store.subscribe(() => {})
  await tick()

  expect(getScrollElement).not.toHaveBeenCalled()
  unsubscribe()
})

test('lets go of a scroll element that is gone by the first render', async () => {
  let element: HTMLDivElement | null = document.createElement('div')
  const store = createVirtualizer<HTMLDivElement, Element>({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => element,
  })
  const unsubscribe = store.subscribe(() => {})
  element = null
  await tick()

  expect(get(store).scrollElement).toBeNull()
  unsubscribe()
})
