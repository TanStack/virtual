// @vitest-environment jsdom
import { get } from 'svelte/store'
import { expect, test } from 'vitest'
import { createVirtualizer } from '../src'

test('keeps the position of an already scrolled element on mount', () => {
  const el = document.createElement('div')
  Object.defineProperty(el, 'scrollTop', {
    value: 1000,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(el, 'scrollHeight', { value: 5000, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)
  const writes: Array<number> = []
  const store = createVirtualizer<HTMLDivElement, Element>({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => el,
    scrollToFn: (offset) => {
      writes.push(offset)
    },
  })
  const unsubscribe = store.subscribe(() => {})

  try {
    expect(writes).toEqual([1000])
    expect(get(store).scrollOffset).toBe(1000)
  } finally {
    unsubscribe()
  }
})
