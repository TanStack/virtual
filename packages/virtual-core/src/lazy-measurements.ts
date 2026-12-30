// Lazy materialization for the lanes===1 fast path. Backed by a
// Float64Array (stride 2: start, size, …); VirtualItems are constructed on
// first indexed read, replacing the stored key. Saves the per-item object
// allocation at large list counts where most items are never visible.

import { getItemStart } from './offset-blocks'
import type { SingleLaneOffsets } from './offset-blocks'
import type { Key, VirtualItem } from './index'

export function getMeasurementKey<TKey extends Key>(
  item: VirtualItem<TKey> | TKey,
): TKey {
  return typeof item === 'object' ? item.key : item
}

// `built` collects the indices whose VirtualItem this view constructed, so a
// later shift of the offsets can refresh just those.
export function createLazyMeasurementsView<TKey extends Key>(
  cache: Array<VirtualItem<TKey> | TKey>,
  offsets: SingleLaneOffsets,
  built: Array<number>,
): Array<VirtualItem<TKey>> {
  const count = cache.length
  return new Proxy(cache, {
    get(target, prop, receiver) {
      if (typeof prop === 'string') {
        // Cheap digit-prefix sniff before number coerce.
        const c = prop.charCodeAt(0)
        if (c >= 48 && c <= 57) {
          const i = +prop
          if (Number.isInteger(i) && i >= 0 && i < count) {
            let v = target[i]!
            if (typeof v !== 'object') {
              const s = getItemStart(offsets, i)
              const size = offsets.flat[i * 2 + 1]!
              v = target[i] = {
                index: i,
                key: v,
                start: s,
                size,
                end: s + size,
                lane: 0,
              }
              built.push(i)
            }
            return v
          }
        }
        if (prop === 'length') return count
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as Array<VirtualItem<TKey>>
}
