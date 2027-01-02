import { classifyScrollEvent } from './scroll-classifier'
import type { ScrollEventKind } from './scroll-classifier'

interface PendingWrite {
  target: number
  smooth: boolean
  lowMaxes?: Array<number>
}

// What a write does to the clamp record: 'retry' records the write if the
// element's max clamps it, 'keep' leaves an older record, and the default
// drops it, as its old target would be written over this write.
type ClampMode = 'retry' | 'keep'

// The virtualizer's writes to the scroll element, and what it still expects
// from them. Offsets are layout positions; the element sits `hold()` behind.
export class ScrollWrites {
  // The last write, from `write` until the next scroll event reports it (the
  // only place it is cleared). Until then `scrollOffset` may still hold the
  // old position.
  //
  // - `target`: where the write puts the element (offset + the adjustment
  //   passed to `scrollToFn`).
  //   Safari (and Chrome/Firefox under certain DPRs) round writes to whole
  //   pixels: wrote 12345.5, read back 12346. A read-back within 1.5px of
  //   `target` is taken as our own and adopts the exact value, so reconcile
  //   does not see a moved target and write again; a user scroll has moved
  //   further by the time it reports.
  // - `smooth`: the write animates, so until it lands the element is
  //   somewhere between the old offset and `target`.
  // - `lowMaxes`: for a command's instant write, each scroll max below
  //   `target` the element had since the write. A command's target is
  //   clamped to the max at the write, but the sizer can shrink under it
  //   before the report (rows measured smaller, a count change) and grow
  //   back, so the read-back is the max the browser clamped to then rather
  //   than the element's current one. Read wherever the sizer can have
  //   been committed (`noteMax`).
  pending: PendingWrite | null = null
  // Where the last scroll event reported our own write, until a report
  // anywhere else. The browser reports the write again when the element
  // comes to rest (`restEcho`).
  private _reportedAt: number | null = null
  // Whether the last scroll event reported our own write (read-back, clamped
  // write, or its echo at rest), rather than an external scroll or animation
  // frame.
  get atOwnWrite() {
    return this._reportedAt !== null
  }
  // A compensation write whose target exceeded the element's scroll max at
  // the moment of the write. The browser clamps such a write because the
  // consumer's sizer has not grown yet: an end-anchored item growing at the
  // bottom only extends `scrollHeight` to its own end, so with
  // `paddingEnd > 0` the clamp lands exactly `paddingEnd` short of the target
  // (#1258). `retryClamped` re-issues the write once the sizer has caught up;
  // the clamped read-back keeps it pending, any other scroll event (a real
  // gesture) cancels it, and so does any later write that does not keep it.
  clamped: { target: number; maxAtWrite: number } | null = null

  constructor(
    private readonly host: {
      // Move the element to its own position `offset`.
      scrollTo: (
        offset: number,
        options: { behavior: ScrollBehavior; adjustments?: number },
      ) => void
      // The element's own scroll range, or null where it cannot be read.
      elementMax: () => number | null
      // How far the element sits behind the layout (the held correction).
      hold: () => number
    },
  ) {}

  write = (
    offset: number,
    {
      adjustments,
      behavior = 'instant',
      clamp,
    }: {
      adjustments?: number
      behavior?: ScrollBehavior
      clamp?: ClampMode
    } = {},
  ) => {
    const write: PendingWrite = {
      target: offset + (adjustments ?? 0),
      smooth: behavior === 'smooth',
    }
    if (clamp === 'retry') {
      this.clamped = this.clampedBy(write.target)
    } else if (clamp !== 'keep') {
      this.clamped = null
    }
    this.pending = write
    this.host.scrollTo(offset - this.host.hold(), { behavior, adjustments })
    return write
  }

  // A write past the element's current max (the sizer has not grown yet) is
  // clamped by the browser; the record for the retry (#1258).
  clampedBy = (target: number) => {
    const elementMax = this.host.elementMax()
    if (elementMax === null) return null
    const maxAtWrite = elementMax + this.host.hold()
    return target > maxAtWrite + 0.5 ? { target, maxAtWrite } : null
  }

  // Write the clamped target again if the element has more room than at the
  // write. Still short (the sizer grew only partially): it is recorded
  // against the new max, so the next opportunity retries.
  retryClamped = () => {
    if (this.clamped === null) return false
    const { target, maxAtWrite } = this.clamped
    const max = (this.host.elementMax() ?? 0) + this.host.hold()
    if (max <= maxAtWrite + 0.5) return false
    this.write(target, { clamp: 'retry' })
    return true
  }

  // Record the element's max, in layout coordinates, as one the pending
  // instant write may be clamped to (see `lowMaxes`). The element cannot
  // clamp below its own 0, which is the hold in layout coordinates.
  noteMax = () => {
    const elementMax = this.host.elementMax()
    if (elementMax === null || this.pending === null) return
    const max = Math.max(elementMax, 0) + this.host.hold()
    if (max >= this.pending.target) return
    const lowMaxes = (this.pending.lowMaxes ??= [])
    if (lowMaxes[lowMaxes.length - 1] !== max) lowMaxes.push(max)
  }

  // Why a scroll event arrived, from the state as it was before the event.
  // `offset` is the reported position in layout coordinates; `elementMax` is
  // the element's own max, read only while scrolling (null otherwise).
  classify = (
    offset: number,
    isScrolling: boolean,
    elementMax: number | null,
    scrollOffset: number | null,
  ) =>
    classifyScrollEvent({
      offset,
      isScrolling,
      elementMax,
      holdOffset: this.host.hold(),
      scrollOffset,
      pendingWrite: this.pending,
      clampedMaxAtWrite: this.clamped?.maxAtWrite ?? null,
      ownWriteAt: this._reportedAt,
    })

  // A scroll event of that kind reported `offset`.
  reported = (kind: ScrollEventKind, offset: number) => {
    this.pending = null
    // Remember where our own write was reported. Its echo at rest leaves
    // that as it is; any other report clears it.
    if (
      kind === 'readBack' ||
      kind === 'clampedReadBack' ||
      kind === 'clampedEcho'
    ) {
      this._reportedAt = offset
    } else if (kind !== 'restEcho') {
      this._reportedAt = null
    }
    // A pending clamped compensation write (#1258) survives only its own
    // read-back, which the browser reports at the scroll max we saw at write
    // time. Anything else is a real gesture (or the write landing after
    // all), so drop it rather than yank the user later. Not
    // `kind !== 'clampedEcho'`: the classifier ranks `readBack` and
    // `clampedReadBack` first, and either can also sit at that max, so the
    // record must survive them too.
    if (
      this.clamped !== null &&
      Math.abs(offset - this.clamped.maxAtWrite) >= 1.5
    ) {
      this.clamped = null
    }
  }

  // The element is let go of: a write to it will never be read back.
  reset = () => {
    this.pending = null
    this._reportedAt = null
    this.clamped = null
  }
}
