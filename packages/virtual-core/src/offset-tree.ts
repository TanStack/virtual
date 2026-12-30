// Start offsets for the lanes===1 fast path: a flat [start, size, ...] array,
// and a Fenwick tree of how far resizes have shifted the starts since. A resize
// then writes up to log2(n) nodes instead of the start of every later item.
//
// The tree adds the shifts in another order than a walk over the items, which
// rounds differently unless every number is whole. So it is only used while all
// starts and shifts are whole numbers. Any other layout stays in `flat`.

export type SingleLaneOffsets = {
  flat: Float64Array
  // Node `i` holds the shifts by the `i & -i` items before item `i`. Null while
  // `flat` alone has the offsets.
  shifts: Float64Array | null
  // How many starts resizes have rewritten in `flat` since the last build.
  walked: number
  // No sum of starts and shifts exceeds this. -1 until a resize after the build
  // looks at the starts, Infinity once one of them is not whole.
  reach: number
}

export const createOffsets = (flat: Float64Array): SingleLaneOffsets => ({
  flat,
  shifts: null,
  walked: 0,
  reach: -1,
})

export function getItemStart(
  { flat, shifts }: SingleLaneOffsets,
  index: number,
) {
  let start = flat[index * 2]!
  // A view kept from a longer list can read past the rows the tree covers.
  if (shifts !== null && index < shifts.length) {
    for (let node = index; node > 0; node &= node - 1) start += shifts[node]!
  }
  return start
}

// Writes the shifts back into `flat`, in O(n).
export function flattenOffsets(offsets: SingleLaneOffsets) {
  const { flat, shifts } = offsets
  if (shifts === null) return
  for (let i = 1; i < shifts.length; i++) {
    // The nodes below `i` already hold their full shift.
    shifts[i]! += shifts[i & (i - 1)]!
    flat[i * 2]! += shifts[i]!
  }
  offsets.shifts = null
}

// Shifts the starts after each of `indices` by its delta. Returns false, with
// all offsets in `flat`, when the caller has to shift them there: some number
// is not whole, or walking over the starts is cheaper.
export function shiftInTree(
  offsets: SingleLaneOffsets,
  indices: Array<number>,
  deltas: Array<number>,
  count: number,
) {
  const { flat } = offsets
  if (offsets.reach < 0) {
    // Looking at every start costs about as much as shifting them all. Do that
    // only after as many were shifted: a list that rebuilds for each new item
    // and then measures it, at its end, would pay for it every time.
    if (offsets.walked < count - 1) return false
    let reach = 0
    for (let i = 0; i < count && reach < Infinity; i++) {
      const start = flat[i * 2]!
      // Adding a shift of 0 would turn -0 into 0.
      if (Math.floor(start) !== start || Object.is(start, -0)) reach = Infinity
      else reach = Math.max(reach, Math.abs(start))
    }
    offsets.reach = reach
  }
  for (const delta of deltas) {
    offsets.reach += Number.isInteger(delta) ? Math.abs(delta) : Infinity
  }
  if (
    offsets.reach > Number.MAX_SAFE_INTEGER ||
    indices.length * Math.log2(count) > count
  ) {
    flattenOffsets(offsets)
    return false
  }

  const shifts = (offsets.shifts ??= new Float64Array(count))
  for (let k = 0; k < indices.length; k++) {
    for (let node = indices[k]! + 1; node < count; node += node & -node) {
      shifts[node]! += deltas[k]!
    }
  }
  return true
}
