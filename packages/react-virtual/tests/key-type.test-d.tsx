import { expectTypeOf, test } from 'vitest'
import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  useVirtualizer,
} from '../src/index'
import type { Key, Virtualizer } from '../src/index'

declare const scrollElement: HTMLDivElement
const ids = ['a', 'b']

test('key stays Key when TKey is not passed', () => {
  const virtualizer = useVirtualizer({
    count: ids.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    getItemKey: (index) => ids[index]!,
  })

  expectTypeOf(virtualizer.getVirtualItems()[0]!.key).toEqualTypeOf<Key>()
  // Code typed with the default params keeps accepting it.
  expectTypeOf(virtualizer).toExtend<Virtualizer<HTMLDivElement, Element>>()
})

test('key stays Key with a string-keyed initialMeasurementsCache', () => {
  const virtualizer = useVirtualizer({
    count: 1,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    initialMeasurementsCache: [
      { key: 'a', index: 0, start: 0, end: 35, size: 35, lane: 0 },
    ],
  })

  expectTypeOf(virtualizer).toExtend<Virtualizer<HTMLDivElement, Element>>()
})

test('key narrows when TKey is passed', () => {
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement, string>({
    count: ids.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    getItemKey: (index) => ids[index]!,
    onChange: (instance) => {
      expectTypeOf(instance.getVirtualItems()[0]!.key).toEqualTypeOf<string>()
    },
    scrollToFn: (offset, options, instance) => {
      expectTypeOf(instance.options.getItemKey(0)).toEqualTypeOf<string>()
      elementScroll(offset, options, instance)
    },
  })

  expectTypeOf(virtualizer.getVirtualItems()[0]!.key).toEqualTypeOf<string>()

  // The built-in helpers accept a narrowed virtualizer.
  observeElementRect(virtualizer, () => {})
  observeElementOffset(virtualizer, () => {})
  elementScroll(0, {}, virtualizer)
})

test('getItemKey must return TKey', () => {
  useVirtualizer<HTMLDivElement, HTMLDivElement, string>({
    count: ids.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 35,
    // @ts-expect-error number is not a string key
    getItemKey: (index) => index,
  })
})
