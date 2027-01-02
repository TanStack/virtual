// The element of a list longer than its spacer (`maxScrollSize`). Its rows are
// drawn `shift` closer to the top than the layout has them: 0 at the start of
// the list, all that the spacer leaves out at its end, and in proportion in
// between. Near both ends the shift stands still, so the reader gets there
// pixel for pixel, and so it does in the content before and after the list,
// which is drawn at its real size.
export class CappedTrack {
  private readonly edge: number
  private readonly excess: number
  // Half of what a pixel of the thumb covers. Less does not show on it, and page
  // keys stay under it.
  private readonly unseen: number

  constructor(
    // The element's scroll range, and the layout's.
    private readonly elementMax: number,
    private readonly layoutMax: number,
    private readonly size: number,
    private readonly before: number,
    private readonly after: number,
  ) {
    this.edge = (elementMax - before - after) / 50
    this.excess = layoutMax - elementMax
    this.unseen = elementMax / (2 * size)
  }

  private shift = (position: number, max: number) => {
    const start = this.before + this.edge
    const share = (position - start) / (max - this.after - this.edge - start)
    return Math.round(Math.min(1, Math.max(0, share)) * this.excess)
  }

  fromElement = (offset: number) => this.shift(offset, this.elementMax)

  fromLayout = (offset: number) => this.shift(offset, this.layoutMax)

  // The shift of a list at rest. A write to the element can lose the wheel step
  // under way, so it stays where the thumb would not show it, except near the
  // ends, which have to be exact.
  atRest = (offset: number, shift: number) => {
    const own = this.fromLayout(offset)
    return own > 0 && own < this.excess && Math.abs(own - shift) < this.unseen
      ? shift
      : own
  }

  atEnd = (offset: number) =>
    offset <= this.before || offset >= this.elementMax - this.after - 1

  isJump = (distance: number, offset: number) =>
    distance > this.size && (distance > this.unseen || this.atEnd(offset))

  // Less than a viewport from an end of the spacer.
  nearEnd = (offset: number) =>
    this.atEnd(offset - this.size) || this.atEnd(offset + this.size)
}
