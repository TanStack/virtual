// Start offsets for the lanes===1 fast path: a flat [start, size, ...] array,
// and a power-of-2 block shift table for resize deltas. A resize updates only
// the remaining rows in its block plus one shift per later block (O(sqrt(n))
// sequential writes), while every start lookup stays O(1) with a single add.
//
// Adding shifts per block changes addition order compared to a linear walk,
// which can round differently unless every start and delta is a safe integer.
// Any layout with fractional values, -0, or values past MAX_SAFE_INTEGER stays
// in `flat`.

export type SingleLaneOffsets = {
  flat: Float64Array
  // Cumulative shift applied to all rows in block `i >>> blockBits`, or null
  // while `flat` alone holds all starts.
  shifts: Float64Array | null
  blockBits: number
  // Number of leading rows in `flat` covered by `shifts`.
  count: number
  // Number of starts rewritten in `flat` by linear walks since last build.
  walked: number
  // Upper bound on |start| + sum(|deltas|), -1 until first check, Infinity if
  // any start or delta is non-integer or -0.
  reach: number
}

export const createOffsets = (flat: Float64Array): SingleLaneOffsets => ({
  flat,
  shifts: null,
  blockBits: 0,
  count: 0,
  walked: 0,
  reach: -1,
})

export function getItemStart(
  { flat, shifts, blockBits, count }: SingleLaneOffsets,
  index: number,
) {
  let start = flat[index * 2]!
  if (shifts !== null && index < count) {
    start += shifts[index >>> blockBits]!
  }
  return start
}

// Writes active block shifts back into `flat` for indices [0, count), in O(n).
export function flattenOffsets(offsets: SingleLaneOffsets) {
  const { flat, shifts, blockBits, count } = offsets
  if (shifts === null) return
  const blockSize = 1 << blockBits
  for (let b = 1; b < shifts.length; b++) {
    const shift = shifts[b]!
    if (shift === 0) continue
    const start = b << blockBits
    const end = Math.min(start + blockSize, count)
    for (let i = start; i < end; i++) flat[i * 2]! += shift
  }
  offsets.shifts = null
}

// Shifts the starts after each of `indices` (sorted ascending) by its delta.
// Returns false, with all offsets flattened into `flat`, when the caller should
// run the linear walk instead: count is small, some number is not a safe
// integer, or the batch touches so many blocks that a linear pass is cheaper.
export function shiftInBlocks(
  offsets: SingleLaneOffsets,
  indices: Array<number>,
  deltas: Array<number>,
  count: number,
) {
  if (count <= 64) return false

  const { flat } = offsets
  if (offsets.reach < 0) {
    // Scanning every start costs about as much as shifting them all. Wait until
    // linear walks have rewritten at least as many starts as there are rows, so
    // a list that rebuilds for each appended item never pays for the scan.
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

  let bits = 6
  while (1 << (bits * 2) < count && bits < 12) bits++
  const blockSize = 1 << bits
  const numBlocks = ((count - 1) >>> bits) + 1
  let blocks = 1
  for (let k = 1; k < indices.length; k++) {
    if (indices[k]! >>> bits !== indices[k - 1]! >>> bits) blocks++
  }
  if (
    offsets.reach > Number.MAX_SAFE_INTEGER ||
    blocks * blockSize + numBlocks >= count
  ) {
    flattenOffsets(offsets)
    return false
  }

  const shifts = (offsets.shifts ??= new Float64Array(numBlocks))
  offsets.blockBits = bits
  offsets.count = count

  let carry = 0
  let nextBlock = 1
  for (let k = 0; k < indices.length; ) {
    const block = indices[k]! >>> bits
    if (carry !== 0) while (nextBlock <= block) shifts[nextBlock++]! += carry
    nextBlock = block + 1
    const blockEnd = Math.min(nextBlock << bits, count)
    let local = 0
    do {
      local += deltas[k]!
      const start = indices[k]! + 1
      const next = ++k < indices.length ? indices[k]! + 1 : blockEnd
      const end = next < blockEnd ? next : blockEnd
      if (local !== 0) {
        for (let i = start; i < end; i++) flat[i * 2]! += local
      }
    } while (k < indices.length && indices[k]! >>> bits === block)
    carry += local
  }
  if (carry !== 0) {
    while (nextBlock < numBlocks) shifts[nextBlock++]! += carry
  }
  return true
}
