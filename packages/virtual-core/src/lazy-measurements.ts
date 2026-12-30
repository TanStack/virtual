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

// The VirtualItem at `i`, built on its first read. `built` collects the indices
// built this way, so a later shift of the offsets can refresh just those.
export function readMeasurement<TKey extends Key>(
  cache: Array<VirtualItem<TKey> | TKey>,
  flat: Float64Array,
  built: Array<number>,
  lanes: Int32Array | undefined,
  i: number,
): VirtualItem<TKey> | undefined {
  if (!(i >= 0 && i < cache.length && Number.isInteger(i))) return undefined
  const v = cache[i]!
  if (typeof v === 'object') return v
  const start = flat[i * 2]!
  const size = flat[i * 2 + 1]!
  built.push(i)
  return (cache[i] = {
    index: i,
    key: v,
    start,
    size,
    end: start + size,
    lane: lanes ? lanes[i]! : 0,
  })
}

export function createLazyMeasurementsView<TKey extends Key>(
  cache: Array<VirtualItem<TKey> | TKey>,
  flat: Float64Array,
  built: Array<number>,
  lanes?: Int32Array,
): Array<VirtualItem<TKey>> {
  return new Proxy(cache, {
    get(target, prop, receiver) {
      if (typeof prop === 'string') {
        // Cheap digit-prefix sniff before number coerce.
        const c = prop.charCodeAt(0)
        if (c >= 48 && c <= 57) {
          return readMeasurement(target, flat, built, lanes, +prop)
        }
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as Array<VirtualItem<TKey>>
}
