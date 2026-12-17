import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  windowScroll,
} from '@tanstack/virtual-core'
import type { ReactiveController, ReactiveControllerHost } from 'lit'
import type {
  Key,
  PartialKeys,
  VirtualizerOptions,
} from '@tanstack/virtual-core'

export * from '@tanstack/virtual-core'

class VirtualizerControllerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
> implements ReactiveController {
  host: ReactiveControllerHost

  private readonly virtualizer: Virtualizer<TScrollElement, TItemElement, TKey>

  private options: VirtualizerOptions<TScrollElement, TItemElement, TKey>

  private cleanup?: () => void

  constructor(
    host: ReactiveControllerHost,
    options: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
  ) {
    this.host = host
    this.options = { ...options }
    this.virtualizer = new Virtualizer(this.resolveOptions(this.options))
    this.host.addController(this)
  }

  public getVirtualizer() {
    return this.virtualizer
  }

  /**
   * Merge a partial options update into the options this controller already
   * holds, push them to the virtualizer, and request a host update. Lit folds
   * a request made from `willUpdate` into the update already in progress.
   *
   * Keys set to `undefined` are ignored, matching core `setOptions`, so a
   * partial update cannot wipe an option stored earlier. Defaults supplied by
   * `VirtualizerController` / `WindowVirtualizerController` stay in place
   * unless a later call replaces them.
   */
  public setOptions(
    options: Partial<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
  ) {
    if (!this.applyOptions(options)) return

    this.virtualizer.setOptions(this.resolveOptions(this.options))
    if (this.cleanup) this.virtualizer._willUpdate()
    this.host.requestUpdate()
  }

  hostConnected() {
    this.cleanup = this.virtualizer._didMount()
    // `hostDisconnected` runs the cleanup returned by `_didMount`, which
    // drops `scrollElement` and its observers. Lit calls `hostUpdated` only
    // when an update runs, and reconnecting a host with no pending update
    // does not schedule one, so scrolling would stop changing the rendered
    // range until a reactive property changed.
    //
    // Scroll elements that are already readable (the window, or a
    // `getScrollElement` that does not use Lit's `ref`) can be observed
    // immediately. `ref` clears its value on disconnect and restores it only
    // after this callback returns, so also request an update: the following
    // `hostUpdated` runs `_willUpdate` once that ref is populated again.
    this.virtualizer._willUpdate()
    this.host.requestUpdate()
  }

  hostUpdated() {
    if (this.cleanup) this.virtualizer._willUpdate()
  }

  hostDisconnected() {
    // Clear the handle first: an observer cleanup can reconnect the host, and
    // the handle that nested `hostConnected` stores must survive.
    const cleanup = this.cleanup
    this.cleanup = undefined
    cleanup?.()
  }

  private applyOptions(
    partial: Partial<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
  ): boolean {
    const next: VirtualizerOptions<TScrollElement, TItemElement, TKey> = {
      ...this.options,
    }
    let changed = false

    for (const key in partial) {
      if (!Object.prototype.hasOwnProperty.call(partial, key)) continue

      const value = partial[key as keyof typeof partial]
      if (value === undefined) continue

      if (!Object.is(next[key as keyof typeof next], value)) {
        changed = true
        Object.assign(next, { [key]: value })
      }
    }

    if (changed) this.options = next
    return changed
  }

  private resolveOptions(
    options: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
  ): VirtualizerOptions<TScrollElement, TItemElement, TKey> {
    return {
      ...options,
      onChange: (instance, sync) => {
        this.host.updateComplete.then(() => this.host.requestUpdate())
        options.onChange?.(instance, sync)
      },
    }
  }
}

export class VirtualizerController<
  TScrollElement extends Element,
  TItemElement extends Element,
  TKey extends Key = Key,
> extends VirtualizerControllerBase<TScrollElement, TItemElement, TKey> {
  constructor(
    host: ReactiveControllerHost,
    options: PartialKeys<
      VirtualizerOptions<TScrollElement, TItemElement, TKey>,
      'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
    >,
  ) {
    super(host, {
      observeElementRect: observeElementRect,
      observeElementOffset: observeElementOffset,
      scrollToFn: elementScroll,
      ...options,
    })
  }
}

export class WindowVirtualizerController<
  TItemElement extends Element,
  TKey extends Key = Key,
> extends VirtualizerControllerBase<Window, TItemElement, TKey> {
  constructor(
    host: ReactiveControllerHost,
    options: PartialKeys<
      VirtualizerOptions<Window, TItemElement, TKey>,
      | 'getScrollElement'
      | 'observeElementRect'
      | 'observeElementOffset'
      | 'scrollToFn'
    >,
  ) {
    super(host, {
      getScrollElement: () => (typeof document !== 'undefined' ? window : null),
      observeElementRect: observeWindowRect,
      observeElementOffset: observeWindowOffset,
      scrollToFn: windowScroll,
      initialOffset: (instance) =>
        typeof document !== 'undefined'
          ? instance.options.horizontal
            ? window.scrollX * (instance.options.isRtl ? -1 : 1)
            : window.scrollY
          : 0,
      ...options,
    })
  }
}
