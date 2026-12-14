import { expectTypeOf, test } from 'vitest'
import { h } from 'vue'
import { useVirtualizer } from '../src/index'
import type { Key } from '../src/index'

declare const scrollElement: HTMLDivElement
const ids = ['a', 'b']

test('key stays Key when TKey is not passed', () => {
  const virtualizer = useVirtualizer({
    count: ids.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    getItemKey: (index) => ids[index]!,
  })

  const item = virtualizer.value.getVirtualItems()[0]!
  expectTypeOf(item.key).toEqualTypeOf<Key>()
  // Vue's `key` does not accept bigint (#819).
  // @ts-expect-error bigint is not a valid Vue key
  h('div', { key: item.key })
})

test('key narrows when TKey is passed', () => {
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement, string>({
    count: ids.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    getItemKey: (index) => ids[index]!,
  })

  const item = virtualizer.value.getVirtualItems()[0]!
  expectTypeOf(item.key).toEqualTypeOf<string>()
  h('div', { key: item.key })
})
