// Lazy materialization of the measurements. Backed by a Float64Array (stride
// 2: start, size, …), and with lanes > 1 an Int32Array of each item's lane;
// VirtualItems are constructed on first indexed read, replacing the stored
// key. Saves the per-item object allocation at large list counts where most
// items are never visible.

import type { Key, VirtualItem } from './index'

export type MeasurementsLayout<TKey extends Key> = {
  flat: Float64Array
  // null for a single lane.
  lanes: Int32Array | null
  // How many of `lanes`, from the first one, stay as they are on a rebuild.
  lanesCached: number
  items: Array<TKey | VirtualItem<TKey>>
  // Indices of `items` holding a VirtualItem instead of a key, so a later
  // shift of the offsets can refresh just those.
  built: Array<number>
}

export function getMeasurementKey<TKey extends Key>(
  item: VirtualItem<TKey> | TKey,
): TKey {
  return typeof item === 'object' ? item.key : item
}

// The VirtualItem at `i`, built on its first read.
export function readMeasurement<TKey extends Key>(
  { flat, lanes, items, built }: MeasurementsLayout<TKey>,
  i: number,
): VirtualItem<TKey> | undefined {
  let v = items[i]
  if (typeof v !== 'object' && i in items) {
    const start = flat[i * 2]!
    const size = flat[i * 2 + 1]!
    v = items[i] = {
      index: i,
      key: v as TKey,
      start,
      size,
      end: start + size,
      lane: lanes ? lanes[i]! : 0,
    }
    built.push(i)
  }
  return v as VirtualItem<TKey> | undefined
}

export function createLazyMeasurementsView<TKey extends Key>(
  layout: MeasurementsLayout<TKey>,
): Array<VirtualItem<TKey>> {
  return new Proxy(layout.items, {
    get(target, prop, receiver) {
      if (typeof prop === 'string') {
        // Cheap digit-prefix sniff before number coerce.
        const c = prop.charCodeAt(0)
        if (c >= 48 && c <= 57) return readMeasurement(layout, +prop)
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as Array<VirtualItem<TKey>>
}
