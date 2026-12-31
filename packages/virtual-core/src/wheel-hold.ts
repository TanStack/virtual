type HoldWindow = Pick<
  Window,
  | 'setTimeout'
  | 'clearTimeout'
  | 'requestAnimationFrame'
  | 'cancelAnimationFrame'
>

// Whether wheel input holds scroll corrections back: from a wheel event until
// 150ms pass without one, whether or not that event scrolled the element.
// Scroll events do not extend it. What WebKit does to a write meanwhile is at
// `_canWriteScroll`, which asks `active()`.
//
// Wheel input that never pauses would park the reader at the top with a
// correction waiting, so there the hold ends early, two frames later (a
// prepend's anchor written at once can be undone, #1398). The next wheel
// event starts it again.
export class WheelHold {
  private _timerId: number | null = null
  // The frame the hold ends in at the top.
  private _topFrameId: number | null = null

  constructor(
    private readonly host: {
      // The scroll element's window, which runs the timer and the frames;
      // null when there is no element.
      getWindow: () => HoldWindow | null
      // A correction waits and the list is at its top.
      atTop: () => boolean
      // The hold ended on its own: the wheel no longer keeps a write back.
      // Called at most once per hold, by the timer or by the frame at the top.
      onEnded: () => void
    },
  ) {}

  active = () => this._timerId !== null

  // End the hold early if it is at the top. Called on every scroll event, and
  // on every wheel event, as at the top the element stops moving and no scroll
  // event comes.
  checkTop = () => {
    const win = this.host.getWindow()
    if (
      win === null ||
      !this.active() ||
      this._topFrameId !== null ||
      !this.host.atTop()
    ) {
      return
    }
    this._topFrameId = win.requestAnimationFrame(() => {
      this._topFrameId = win.requestAnimationFrame(() => {
        this._topFrameId = null
        // Within the two frames the timer or a command can have ended the
        // hold, and the reader can have turned back.
        if (this.active() && this.host.atTop()) this._finish()
      })
    })
  }

  // Drop the hold, and its timer with it, without `onEnded`.
  //
  // A frame `checkTop` has asked for keeps running, on purpose: `onWheel` calls
  // this on every event, so cancelling it here would start the two frames over
  // each time, and a wheel that never pauses would stay parked at the top.
  end = () => {
    if (this._timerId === null) return
    this.host.getWindow()?.clearTimeout(this._timerId)
    this._timerId = null
  }

  // Follow the wheel events on `target`; the returned function stops and
  // drops the hold. Only WebKit needs it: the gating by `isWebKit()` lives
  // where this is called.
  listen = (target: EventTarget) => {
    const onWheel = () => {
      const win = this.host.getWindow()
      if (win === null) return
      this.end()
      this._timerId = win.setTimeout(this._finish, 150)
      this.checkTop()
    }
    target.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      target.removeEventListener('wheel', onWheel)
      this.end()
      if (this._topFrameId !== null) {
        this.host.getWindow()?.cancelAnimationFrame(this._topFrameId)
        this._topFrameId = null
      }
    }
  }

  private _finish = () => {
    this.end()
    this.host.onEnded()
  }
}
