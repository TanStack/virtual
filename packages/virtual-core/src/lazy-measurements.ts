// Lazy materialization of the measurements. Backed by a Float64Array (stride
// 2: start, size, …), and with lanes > 1 an Int32Array of each item's lane;
// VirtualItems are constructed on first indexed read, replacing the stored
// key. Saves the per-item object allocation at large list counts where most
// items are never visible.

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
  flat: Float64Array,
  built: Array<number>,
  lanes?: Int32Array,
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
              const s = flat[i * 2]!
              v = target[i] = {
                index: i,
                key: v,
                start: s,
                size: flat[i * 2 + 1]!,
                end: s + flat[i * 2 + 1]!,
                lane: lanes ? lanes[i]! : 0,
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
