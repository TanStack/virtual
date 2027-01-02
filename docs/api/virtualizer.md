---
title: Virtualizer
---

The `Virtualizer` class is the core of TanStack Virtual. Virtualizer instances are usually created for you by your framework adapter, but you do receive the virtualizer directly.

```tsx
export class Virtualizer<TScrollElement = unknown, TItemElement = unknown> {
  constructor(options: VirtualizerOptions<TScrollElement, TItemElement>)
}
```

### Using the core without a framework

With `@tanstack/virtual-core` alone, you do what an adapter does for you: pass the DOM functions, attach the virtualizer to its scroll element, and render again on `onChange`. The scroll element needs a fixed size and `overflow: auto`, and the element that holds the rows needs `position: relative`:

```html
<div id="scroller" style="height: 400px; overflow: auto">
  <div id="sizer" style="position: relative; width: 100%"></div>
</div>
```

```ts
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
} from '@tanstack/virtual-core'

const scrollElement = document.querySelector<HTMLDivElement>('#scroller')!
const sizer = document.querySelector<HTMLDivElement>('#sizer')!

const virtualizer = new Virtualizer<HTMLDivElement, HTMLDivElement>({
  count: 10000,
  getScrollElement: () => scrollElement,
  estimateSize: () => 35,
  observeElementRect,
  observeElementOffset,
  scrollToFn: elementScroll,
  onChange: () => render(),
})

function render() {
  sizer.style.height = `${virtualizer.getTotalSize()}px`
  sizer.replaceChildren(
    ...virtualizer.getVirtualItems().map((item) => {
      const row = document.createElement('div')
      row.textContent = `Row ${item.index}`
      row.style.position = 'absolute'
      row.style.top = '0'
      row.style.width = '100%'
      row.style.height = `${item.size}px`
      row.style.transform = `translateY(${item.start}px)`
      return row
    }),
  )
}

const cleanup = virtualizer._didMount()
virtualizer._willUpdate()
render()

// When the list is removed:
// cleanup()
```

`_willUpdate()` attaches the virtualizer to the element that `getScrollElement` returns: it reads the element's size and scroll offset and starts to observe them. Until it runs, the virtualizer has no viewport size and `getVirtualItems()` returns an empty array. Call it again if `getScrollElement` can return a different element. The function that `_didMount()` returns removes the listeners and observers.

For a window scroller, use `observeWindowRect`, `observeWindowOffset`, and `windowScroll`, with `getScrollElement: () => window`, and remove the fixed `height` and `overflow` from `#scroller` so the page scrolls instead.

#### Dynamic row sizes

Don't set a fixed `height` on the row. Set `data-index` on each row, and after the rows are in the DOM, pass each one to `virtualizer.measureElement(row)`. A measurement that changes a size calls `onChange` before the loop ends, so don't render from it while you measure. Render again after the loop instead, until a pass changes no size. A row the virtualizer already measured doesn't change, so this stops when no new row comes into the range. Declare the flags before `_willUpdate()` runs, because it calls `onChange` right away:

```ts
let measuring = false
let sizeChanged = false

// In the options:
// onChange: () => (measuring ? (sizeChanged = true) : render()),

function render() {
  sizer.style.height = `${virtualizer.getTotalSize()}px`
  const rows = virtualizer.getVirtualItems().map((item) => {
    const row = document.createElement('div')
    row.dataset.index = String(item.index)
    row.textContent = `Row ${item.index}`
    row.style.position = 'absolute'
    row.style.top = '0'
    row.style.width = '100%'
    row.style.transform = `translateY(${item.start}px)`
    return row
  })
  sizer.replaceChildren(...rows)

  measuring = true
  sizeChanged = false
  rows.forEach((row) => virtualizer.measureElement(row))
  measuring = false
  if (sizeChanged) render()
}
```

## Required Options

### `count`

```tsx
count: number
```

The total number of items to virtualize.

### `getScrollElement`

```tsx
getScrollElement: () => TScrollElement
```

A function that returns the scrollable element for the virtualizer. It may return null if the element is not available yet.

### `estimateSize`

```tsx
estimateSize: (index: number) => number
```

> 🧠 If you are dynamically measuring your elements, it's recommended to estimate the largest possible size (width/height, within comfort) of your items. This will help the virtualizer calculate more accurate initial positions.

This function is passed the index of each item and should return the actual size (or estimated size if you will be dynamically measuring items with `virtualItem.measureElement`) for each item. This measurement should return either the width or height depending on the orientation of your virtualizer.

Passing a new `estimateSize` function does not recalculate the item sizes the virtualizer already has. If the estimate depends on something that changes, such as the window width, call [`measure({ keepMeasured: true })`](#measure) when it changes. The virtualizer then lays the items out again with the new estimate and keeps the sizes it measured with `measureElement`.

```tsx
const { width } = useWindowSize()

const virtualizer = useVirtualizer({
  // ...
  estimateSize: () => width / 10,
})

useLayoutEffect(() => {
  virtualizer.measure({ keepMeasured: true })
}, [virtualizer, width])
```

In React, call it in `useLayoutEffect`. In `useEffect`, the old layout can show for one frame.

## Optional Options

### `enabled`

```tsx
enabled?: boolean
```

Set to `false` to disable scrollElement observers and reset the virtualizer's state

### `debug`

```tsx
debug?: boolean
```

Set to `true` to enable debug logs

### `initialRect`

```tsx
initialRect?: Rect
```

The initial `Rect` of the scrollElement. This is mostly useful if you need to run the virtualizer in an SSR environment, otherwise the initialRect will be calculated on mount by the `observeElementRect` implementation.

### `onChange`

```tsx
onChange?: (instance: Virtualizer<TScrollElement, TItemElement>, sync: boolean) => void
```

A callback function that fires when the virtualizer's internal state changes. It's passed the virtualizer instance and the sync parameter.

The sync parameter indicates whether scrolling is currently in progress. It is `true` when scrolling is ongoing, and `false` when scrolling has stopped or other actions (such as resizing) are being performed.

### `overscan`

```tsx
overscan?: number
```

The number of items to render above and below the visible area. Increasing this number will increase the amount of time it takes to render the virtualizer, but might decrease the likelihood of seeing slow-rendering blank items at the top and bottom of the virtualizer when scrolling. The default value is `1`. When `lanes` is greater than `1`, overscan counts whole rows of `lanes` items, so every lane renders the same number of extra items.

### `horizontal`

```tsx
horizontal?: boolean
```

Set this to `true` if your virtualizer is oriented horizontally.

### `paddingStart`

```tsx
paddingStart?: number
```

The padding to apply to the start of the virtualizer in pixels.

### `paddingEnd`

```tsx
paddingEnd?: number
```

The padding to apply to the end of the virtualizer in pixels.

### `scrollPaddingStart`

```tsx
scrollPaddingStart?: number
```

The padding to apply to the start of the virtualizer in pixels when scrolling to an element.

### `scrollPaddingEnd`

```tsx
scrollPaddingEnd?: number
```

The padding to apply to the end of the virtualizer in pixels when scrolling to an element.

### `initialOffset`

```tsx
initialOffset?: number | ((instance: Virtualizer<TScrollElement, TItemElement>) => number)
```

The position where the list is scrolled to on render. This is useful if you are rendering the virtualizer in a SSR environment or are conditionally rendering the virtualizer. A function is passed the virtualizer instance, and must not call methods that read the scroll offset, such as `getVirtualItems`.

When it is not set, the virtualizer starts at the position the scroll element already has when it attaches, so mounting into an element that is already scrolled does not move it. An explicit `initialOffset` is written even when the element is scrolled.

### `getItemKey`

```tsx
getItemKey?: (index: number) => Key
```

This function is passed the index of each item and should return a unique key for that item. The default functionality of this function is to return the index of the item, but you should override this when possible to return a unique identifier for each item across the entire set.

`Key` is `number | string | bigint`. To narrow the type of `virtualItem.key`, pass the key type as the third type parameter, for example when Vue's `key` or your version of `@types/react` does not accept `bigint` keys. The key type is not inferred from `getItemKey`, so it stays `Key` unless you pass it:

```tsx
const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement, string>({
  count: items.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 35,
  getItemKey: (index) => items[index].id,
})
```

A virtualizer with a narrowed key type is not assignable to `Virtualizer<TScrollElement, TItemElement>`. If your own helpers accept any virtualizer, type them with `Virtualizer<TScrollElement, TItemElement, any>`.

**Note:** The virtualizer automatically invalidates its measurement cache when measurement-affecting options change, ensuring `getTotalSize()` and other measurements return fresh values. While the virtualizer intelligently tracks which options actually affect measurements, it's still better to memoize `getItemKey` (e.g., using `useCallback` in React) to avoid unnecessary recalculations.

### `rangeExtractor`

```tsx
rangeExtractor?: (range: Range) => number[]
```

This function receives visible range indexes and should return array of indexes to render. This is useful if you need to add or remove items from the virtualizer manually regardless of the visible range, eg. rendering sticky items, headers, footers, etc. The default range extractor implementation will return the visible range indexes and is exported as `defaultRangeExtractor`. When `lanes` is greater than `1`, `range.lanes` holds the lane count and `defaultRangeExtractor` applies `overscan` as whole rows; a custom extractor that computes its own indexes should do the same to keep lanes aligned.

### `scrollToFn`

```tsx
scrollToFn?: (
  offset: number,
  options: { adjustments?: number; behavior?: 'auto' | 'smooth' | 'instant' },
  instance: Virtualizer<TScrollElement, TItemElement>,
) => void
```

An optional function that (if provided) should implement the scrolling behavior for your scrollElement. It will be called with the following arguments: 

- An `offset` (in pixels) to scroll towards.
- An object indicating whether there was a difference between the estimated size and actual size (`adjustments`) and/or whether scrolling was called with a smooth animation (`behaviour`).
- The virtualizer instance itself. 

Note that built-in scroll implementations are exported as `elementScroll` and `windowScroll`, which are automatically configured by the framework adapter functions like `useVirtualizer` or `useWindowVirtualizer`.

### `observeElementRect`

```tsx
observeElementRect: (
  instance: Virtualizer<TScrollElement, TItemElement>,
  cb: (rect: Rect) => void,
) => void | (() => void)
```

An optional function that if provided is called when the scrollElement changes and should implement the initial measurement and continuous monitoring of the scrollElement's `Rect` (an object with `width` and `height`). It's called with the instance (which also gives you access to the scrollElement via `instance.scrollElement`. Built-in implementations are exported as `observeElementRect` and `observeWindowRect` which are automatically configured for you by your framework adapter's exported functions like `useVirtualizer` or `useWindowVirtualizer`.

The built-in `observeElementRect` measures the visible client area (`clientWidth` and `clientHeight`), excluding borders and scrollbars. Custom implementations should report the same viewport dimensions.

### `observeElementOffset`

```tsx
observeElementOffset: (
    instance: Virtualizer<TScrollElement, TItemElement>,
    cb: (offset: number) => void,
  ) => void | (() => void)
```

An optional function that if provided is called when the scrollElement changes and should implement the initial measurement and continuous monitoring of the scrollElement's scroll offset (a number). It's called with the instance (which also gives you access to the scrollElement via `instance.scrollElement`. Built-in implementations are exported as `observeElementOffset` and `observeWindowOffset` which are automatically configured for you by your framework adapter's exported functions like `useVirtualizer` or `useWindowVirtualizer`.

### `measureElement`

```tsx
measureElement?: (
  element: TItemElement,
  entry: ResizeObserverEntry | undefined,
  instance: Virtualizer<TScrollElement, TItemElement>,
) => number
```

This optional function is called when the virtualizer needs to dynamically measure the size (width or height) of an item.

> 🧠 You can use `instance.options.horizontal` to determine if the width or height of the item should be measured.

### `maxScrollSize`

```tsx
maxScrollSize?: number
```

A million 50px rows need a 50,000,000px spacer. Browsers limit how tall or wide an element can be, so the last rows can be unreachable. `maxScrollSize` limits the size of the scrollable area in CSS pixels and moves all visible rows by the same amount, so every row keeps its real size. It is off by default, and a list that fits under it behaves as without it.

```tsx
const list = useVirtualizer({
  count: 1_000_000,
  estimateSize: () => 50,
  getScrollElement: () => parentRef.current,
  maxScrollSize: 8_000_000,
})
```

8 million pixels works in Chromium, Firefox and WebKit, at every zoom level we tried, up to 1500%. (Above a `devicePixelRatio` of about 4.2, for example at 420% zoom, Chromium makes the element shorter than that, and the list uses what it gets. Content after the list is then cut off, so with such content use 2 million.) Stay well below 17.8 million: Firefox drops a taller height altogether.

Use `getTotalSize()` for the spacer and `item.start - scrollMargin` to position each row. Set `overflow: clip` on the spacer: a row past its end would extend the scroll range and count as content after the list, and a list that loads more rows could then keep loading by itself. Use one capped list per scroll axis, with a cap many times the height (or width) of the viewport. Other content in the same scroller is scrolled at its real size.

- A wheel, a key or a finger moves the list pixel for pixel. Dragging the thumb, or setting `scrollTop` yourself, moves through the whole list in proportion. The virtualizer follows how far a wheel turns, knows a fling by its touch events, and tells the rest by distance: more than a viewport and more than half a pixel of the thumb (about 6,700px for 8 million in a 600px viewport, less in a taller one) is a drag. So a very slow drag moves like a wheel, and a page key held down while the page is busy, or content above the list that grows by more than that at once, can move the list like a drag.
- The thumb moves to its proportional place when scrolling stops, if it is visibly off.
- A wheel goes on where the scrollable area ends and the list does not. For keys and a finger, the ends of the scrollable area are the ends of the list until they pause. In a list that loads more rows at its end, page keys or quick swipes without a pause can skip the rows that just loaded.
- Use `scrollToIndex` or `scrollToOffset` for exact jumps. They land at once, also with `behavior: 'smooth'`, and so does `followOnAppend: 'smooth'`.
- `scrollOffset`, `initialOffset`, `getOffsetForIndex` and `measurementsCache` use the list's full layout, not the element's position. Save `scrollOffset` to restore an exact position.
- A custom `scrollToFn` receives the element's offset, in the same coordinates as `scrollTop` or `scrollLeft` before RTL adjustment. It must move the element before returning when asked for an instant scroll, not on the next animation frame.
- The items from `getVirtualItems()` are new objects when the range changes. A memoized row should take `item.index` or `item.key`, not `item`.

### `scrollMargin`

```tsx
scrollMargin?: number
```

With this option, you can specify where the scroll offset should originate. Typically, this value represents the space between the beginning of the scrolling element and the start of the list. This is especially useful in common scenarios such as when you have a header preceding a window virtualizer or when multiple virtualizers are utilized within a single scrolling element. If you are using absolute positioning of elements, you should take into account the `scrollMargin` in your CSS transform:
```tsx
transform: `translateY(${
   virtualRow.start - rowVirtualizer.options.scrollMargin
}px)` 
``` 
To dynamically measure value for `scrollMargin` you can use `getBoundingClientRect()` or ResizeObserver. This is helpful in scenarios when items above your virtual list might change their height.   

With several lists in one scroller, put an empty `<div>` right before each list and use its top as that list's `scrollMargin`. Read `offsetTop` (give the scroller `position: relative`) from a `ResizeObserver` on the scroller's content.

The virtualizer does not move the scroll position when `scrollMargin` changes. When content above the visible area changes height, Chromium and Firefox keep the rows in place with their scroll anchoring. Safari does not support it, and `overflow-anchor: none` turns it off. There, move the scroll position yourself, once, from the element that changed:

```ts
function keepScrollOnResize(scroller: HTMLElement, el: HTMLElement) {
  const nativeAnchoring =
    CSS.supports('overflow-anchor', 'auto') &&
    getComputedStyle(scroller).overflowAnchor !== 'none'
  let height = el.getBoundingClientRect().height
  const observer = new ResizeObserver(() => {
    const rect = el.getBoundingClientRect()
    const delta = rect.height - height
    height = rect.height
    if (nativeAnchoring || delta === 0) return
    // Only content that was entirely above the visible area.
    if (rect.bottom - delta <= scroller.getBoundingClientRect().top) {
      scroller.scrollTop += delta
    }
  })
  observer.observe(el)
  return () => observer.disconnect()
}
```

Do it once per changed element, not once per list: every list below it shares the same scroll position.

### `gap`

```tsx
gap?: number
```

This option allows you to set the spacing between items in the virtualized list. It's particularly useful for maintaining a consistent visual separation between items without having to manually adjust each item's margin or padding. The value is specified in pixels.

### `indexAttribute`

```tsx
indexAttribute?: string
```

**Default:** `'data-index'`

The name of the DOM attribute the virtualizer reads to find out which item a measured element belongs to. It is read by `measureElement` and by the `ResizeObserver` that keeps measurements up to date, so every element you measure must carry it, set to the item's index.

The default is enough for a single virtualizer. Change it when **two virtualizers measure the same element**, as in a grid with both a row and a column virtualizer: a cell can't carry two different indexes in one `data-index` attribute, so give each virtualizer its own attribute:

```tsx
const rowVirtualizer = useVirtualizer({
  count: rows.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 35,
  indexAttribute: 'data-row-index',
})

const columnVirtualizer = useVirtualizer({
  horizontal: true,
  count: columns.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 100,
  indexAttribute: 'data-column-index',
})

// ...

<div
  data-row-index={virtualRow.index}
  data-column-index={virtualColumn.index}
  ref={(node) => {
    rowVirtualizer.measureElement(node)
    columnVirtualizer.measureElement(node)
  }}
/>
```

If the attribute is missing on a measured element, the virtualizer logs a warning (`Missing attribute name '<indexAttribute>={index}' on measured element.`) and skips the measurement.

### `lanes`

```tsx
lanes: number
```

The number of lanes the list is divided into (aka columns for vertical lists and rows for horizontal lists). Items are assigned to the lane with the shortest total size. By default, lane assignments are cached immediately based on `estimateSize` to prevent items from jumping between lanes (see `laneAssignmentMode` below to change this behavior).

### `laneAssignmentMode`

```tsx
laneAssignmentMode?: 'estimate' | 'measured'
```

**Default**: `'estimate'`

Controls when lane assignments are cached in a masonry layout.

- `'estimate'` (default): lane assignments are cached immediately based on `estimateSize`. This keeps items from jumping between lanes, but assignments may be suboptimal when the estimate is inaccurate.
- `'measured'`: lane caching is deferred until items are measured via `measureElement`, so assignments reflect actual measured sizes. After the initial measurement, lanes are cached and remain stable.

With `'estimate'`, measured sizes that differ from `estimateSize` make the lanes drift apart as the list grows. Items next to each other on screen then have indexes far apart, and since the rendered range is one block of consecutive indexes, it also includes the off-screen items between them. For example, with 4 lanes, 5,000 items estimated at 250px and measured between 100px and 400px, about 90 items render while about 22 are visible. If your item sizes vary a lot and you measure them with `measureElement`, use `'measured'`, which assigns lanes from the first measured sizes and avoids most of this drift. Lanes stay fixed after that, so items that change size later can still make the lanes uneven.

### `anchorTo`

```tsx
anchorTo?: 'start' | 'end'
```

**Default:** `'start'`

Controls which side of the scrollable content should be treated as the stable anchor when list data changes. The default `'start'` preserves TanStack Virtual's existing top/left anchored behavior.

Set `anchorTo: 'end'` for chat, logs, and reverse/inverted feeds. In end-anchored mode, the virtualizer keeps the current visible item stable when older items are prepended, and keeps an end-pinned viewport pinned when the last item grows during streaming output. See the [Chat guide](../chat) for the full pattern.

For prepend stability, use a stable `getItemKey` based on each item's persistent id. Index keys cannot distinguish prepends from appends after items shift.

The current visible item also stays in place when `paddingStart` changes. Put content above the items whose height can change, such as a "Load earlier messages" header, in `paddingStart`.

The virtualizer does not anchor a `scrollMargin` change. When content above the list changes height and `scrollMargin` follows it, the browser's own scroll anchoring keeps the rows in place in Chromium and Firefox (except at a scroll offset of 0). Safari does not support scroll anchoring, and `overflow-anchor: none` on the scroll element (or on `html` or `body` for a window virtualizer) turns it off. There the rows move by that change in height, unless the app moves the scroll position itself (see [`scrollMargin`](#scrollmargin)).

### `followOnAppend`

```tsx
followOnAppend?: boolean | 'auto' | 'smooth' | 'instant'
```

**Default:** `false`

When used with `anchorTo: 'end'`, controls whether the virtualizer scrolls to the end after new items are appended. The follow only happens if the viewport was already at the end before the append; users who have scrolled up to read history are not pulled down.

Passing `true` is equivalent to `'auto'`. Passing a scroll behavior uses that behavior for the follow.

Following also works when older items are trimmed from the start in the same update without increasing the count. This requires persistent keys, a non-empty suffix of the old list retained in order, and appended items with new keys. Non-growing updates with no retained items are not automatically followed.

This option does not follow prepends. It only follows appended output, and only when the viewport was already within `scrollEndThreshold` of the end before the append.

### `scrollEndThreshold`

```tsx
scrollEndThreshold?: number
```

**Default:** `1`

The pixel threshold used by `isAtEnd()` and `followOnAppend` to decide whether the viewport is close enough to the end to count as pinned.

### `isScrollingResetDelay`

```tsx
isScrollingResetDelay: number
```

This option allows you to specify the duration to wait after the last scroll event before resetting the isScrolling instance property. The default value is 150 milliseconds. 

The implementation of this option is driven by the need for a reliable mechanism to handle scrolling behavior across different browsers. Until all browsers uniformly support the scrollEnd event.

### `useScrollendEvent`

```tsx
useScrollendEvent: boolean
```

When enabled, the virtualizer listens for the native `scrollend` event on the scroll target. If the target does not support `scrollend` or this option is disabled, the virtualizer resets `isScrolling` after `isScrollingResetDelay` milliseconds without a scroll event. The default value is `false`.

### `isRtl`

```tsx
isRtl: boolean
```

Whether to invert horizontal scrolling to support right-to-left language locales.

### `initialMeasurementsCache`

```tsx
initialMeasurementsCache: Array<VirtualItem>
```

**Default:** `[]`

A previously-captured snapshot of measured item sizes (from `takeSnapshot()`) to seed the virtualizer with on mount. Useful for restoring scroll position after navigation: persist the result of `takeSnapshot()` (plus the current `scrollOffset`) in your route state, then pass them back as `initialMeasurementsCache` and `initialOffset` to land users at the same position without re-measuring everything from scratch.

Items not present in the cache fall back to `estimateSize`; items present have their measured `size` restored. The cache is consumed only once, on the first `getMeasurements()` call after mount.

### `useAnimationFrameWithResizeObserver`

```tsx
useAnimationFrameWithResizeObserver: boolean
```

**Default:** `false`

When enabled, defers ResizeObserver measurement processing to the next animation frame using `requestAnimationFrame`.

**Important:** This option typically **should not be enabled** in most cases. ResizeObserver callbacks already execute at an optimal time in the browser's rendering pipeline (after layout, before paint), and the measurements provided in the callback are pre-computed by the browser without causing additional reflows.

**Potential use cases:**
- If you're performing heavy DOM mutations in response to size changes and want to batch them with the next render cycle
- As a workaround for the "ResizeObserver loop completed with undelivered notifications" error (though this usually indicates a deeper issue that should be fixed)

**Tradeoffs:**
- **Adds ~16ms delay:** Measurements are deferred to the next frame, which can cause visual artifacts, stale measurements, or slower time-to-interactive
- **No batching benefit:** ResizeObserver already batches multiple element resizes into a single callback
- **Defeats optimization:** The browser has already computed the measurements synchronously; deferring them provides no performance benefit for reading values

Only enable this option if you have a specific reason and have measured that it improves your use case.

### `useCachedMeasurements`

```tsx
useCachedMeasurements?: boolean
```

**Default:** `false`

When enabled, the default `measureElement` implementation skips DOM measurement and returns the previously cached size for each item (falling back to `estimateSize` if no cached size exists).

While enabled, the virtualizer also ignores every size the scroll element reports and keeps the size it holds: the last measured one, or `initialRect` if it has none, the same way items keep their cached size or `estimateSize`.

This is useful when the virtualized list is temporarily hidden (e.g. via `display: none` on a parent element, like an inactive tab). Without this option, the ResizeObserver reports size `0` for the scroll element and all items when hidden, which unmounts the items and resets all measurements. When the list becomes visible again, items are rendered and measured again, which can cause layout shifts.

**Usage:** turning the option on and off at the right time is up to you:

- Turn it on in the same update that hides the list, and off in the same update that shows it.
- Sizes reported while the option is on are dropped, not applied later. A ResizeObserver reports a size only when it changes, so if you turn the option off after the list is shown, the virtualizer keeps the old sizes until the next resize.
- A list that mounts with the option on has no measured size, so it uses `initialRect`. Set it if the list should render items; with the default (`0` x `0`) it renders nothing until the option is off and the next resize comes.

```tsx
const virtualizer = useVirtualizer({
  // ...
  useCachedMeasurements: tab !== currentTab,
})
```

> ⚠️ For items, this option only affects the default `measureElement`. If you provide a custom `measureElement`, you are responsible for handling this case yourself.

## Virtualizer Instance

The following properties and methods are available on the virtualizer instance:

### `options`

```tsx
options: readonly Required<VirtualizerOptions<TScrollElement, TItemElement>>
```

The current options for the virtualizer. This property is updated via your framework adapter and is read-only.

### `scrollElement`

```tsx
scrollElement: readonly TScrollElement | null
```

The current scrollElement for the virtualizer. This property is updated via your framework adapter and is read-only.

### `getVirtualItems`

```tsx
type getVirtualItems = () => VirtualItem[]
```

Returns the virtual items for the current state of the virtualizer.

### `getVirtualIndexes`

```tsx
type getVirtualIndexes = () => number[]
```

Returns the virtual row indexes for the current state of the virtualizer.

### `scrollToOffset`

```tsx
scrollToOffset: (
  toOffset: number,
  options?: {
    align?: 'start' | 'center' | 'end' | 'auto',
    behavior?: 'auto' | 'smooth',
    onSettled?: (reached: boolean) => void
  }
) => void
```

Scrolls the virtualizer to the pixel offset provided. You can optionally pass an alignment mode to anchor the scroll to a specific part of the scrollElement. Pass [`onSettled`](#onsettled) to be told when the scroll is over.

### `scrollToIndex`

```tsx
scrollToIndex: (
  index: number,
  options?: {
    align?: 'start' | 'center' | 'end' | 'auto',
    behavior?: 'auto' | 'smooth',
    onSettled?: (reached: boolean) => void
  }
) => void
```

Scrolls the virtualizer to the items of the index provided. You can optionally pass an alignment mode to anchor the scroll to a specific part of the scrollElement. Pass [`onSettled`](#onsettled) to be told when the scroll is over.

> 🧠 During smooth scrolling, the virtualizer only measures items within a buffer range around the scroll target. Items far from the target are skipped to prevent their size changes from shifting the target position and breaking the smooth animation.
>
> Because of this, the preferred layout strategy for smooth scrolling is **block translation** — translate the entire rendered block using the first item's `start` offset, rather than positioning each item independently with absolute positioning. This ensures items stay correctly positioned relative to each other even when some measurements are skipped.

### `scrollBy`

```tsx
scrollBy: (
  delta: number,
  options?: {
    behavior?: 'auto' | 'smooth',
    onSettled?: (reached: boolean) => void
  }
) => void
```

Scrolls the virtualizer by the specified number of pixels relative to the current scroll position. Pass [`onSettled`](#onsettled) to be told when the scroll is over.

### `scrollToEnd`

```tsx
scrollToEnd: (
  options?: {
    behavior?: 'auto' | 'smooth' | 'instant',
    onSettled?: (reached: boolean) => void
  }
) => void
```

Scrolls the virtualizer to the end of the content. For vertical lists this is the bottom; for horizontal lists this is the right edge.

This is useful for "Jump to latest" controls in chat and log views. Pass [`onSettled`](#onsettled) to be told when the scroll is over.

### `onSettled`

```tsx
onSettled?: (reached: boolean) => void
```

An option of `scrollToOffset`, `scrollToIndex`, `scrollBy` and `scrollToEnd`. These do not finish when they return: the virtualizer writes the position, waits for the browser to report it, and keeps correcting toward the target while items are measured. Pass `onSettled` to be told when that is over:

```tsx
virtualizer.scrollToIndex(index, {
  align: 'start',
  onSettled: (reached) => {
    if (reached) highlightRow(index)
  },
})
```

`onSettled` is called once for the command it was passed to:

- `reached` is `true` when the virtualizer arrived at the target. At that moment `scrollOffset` is within a pixel of it, and `getVirtualItems()` returns the items for it.
- `reached` is `false` when the command ended any other way: the user scrolled, another scroll command replaced it, `cancelScroll()` was called, the scroll element went away, or the virtualizer gave up on a target it could not reach.

It runs in a microtask, so never inside the call that started the command, and it is safe to start another scroll command from it. `reached` describes how the command ended, not where the list is when `onSettled` runs: a command started in the same task as the one that ended, for example from `onChange`, can have moved it again by then. A command is finished on an animation frame, so in a tab the browser is not painting `onSettled` waits until it does.

A few cases to know about:

- The scroll element going away includes the component unmounting, so `onSettled(false)` can run after it has. Guard anything that must not run then.
- A command made before the virtualizer has its scroll element, or with `enabled: false`, reports `false`: nothing is scrolled.
- A target is clamped to what the list can scroll to, so a `scrollToOffset` past the end reports `true` at the end.
- The scroll that [`followOnAppend`](#followonappend) makes for appended items replaces a command in flight. A `scrollToEnd` carries on as that scroll and reports when it lands; any other command reports `false`. While items keep being appended before each of these scrolls has landed, the `scrollToEnd` does not report: it reports once they stop.
- On an empty list `scrollToIndex` reports `false`, as there is no item to go to. It also reports `false` if the list is empty on a frame before the command settles. `scrollToEnd` reports `true` on an empty list. If items arrive before that `scrollToEnd` is over, it goes to their end and reports from there.
- A user scroll ends an instant `scrollToIndex` or `scrollToEnd` straight away. It does not end a `scrollToOffset`, a `scrollBy`, or a smooth scroll that is still travelling: `onSettled` then reports `false` only when the virtualizer gives up on the target, about five seconds later, or `true` if the position is back at the target before that.

### `cancelScroll`

```tsx
cancelScroll: () => void
```

Cancels an in-flight `scrollToIndex`, `scrollToOffset`, `scrollBy` or `scrollToEnd`. After those calls, the virtualizer keeps correcting toward the target for a short time while items are measured. Call `cancelScroll` when the user starts their own scroll (for example from `wheel`, `touchstart` or `keydown` handlers) so the viewport stays where the user takes it.

The current scroll position is not changed. It does nothing when no scroll is in flight.

### `getDistanceFromEnd`

```tsx
getDistanceFromEnd: () => number
```

Returns the current pixel distance from the end of the virtualized content.

For a vertical list, this is the distance from the bottom.

### `isAtEnd`

```tsx
isAtEnd: (threshold?: number) => boolean
```

Returns whether the viewport is within `threshold` pixels of the end. If no threshold is provided, `scrollEndThreshold` is used.

Use this to decide whether to show "Jump to latest" UI or whether incoming output should be treated as pinned.

### `getTotalSize`

```tsx
getTotalSize: () => number
```

Returns the size in pixels to give the spacer, capped by [`maxScrollSize`](#maxscrollsize) when set. This measurement will incrementally change if you choose to dynamically measure your elements as they are rendered.

### `measure`

```tsx
measure: (options?: { keepMeasured?: boolean }) => void
```

Resets any prev item measurements. Every item uses `estimateSize` again, including measured ones. A rendered item is measured again only when its size changes, so it can keep the estimated size. Call it when the real item sizes can change, for example after the width or the fonts change.

With `keepMeasured: true`, the virtualizer keeps the sizes it measured and lays out the other items again with the current `estimateSize`. Use it when only the estimate changed. See [`estimateSize`](#estimatesize).

### `takeSnapshot`

```tsx
takeSnapshot: () => Array<VirtualItem>
```

Returns a snapshot of currently-measured items as plain `VirtualItem`
objects, suitable for round-tripping through state storage and feeding
back as `initialMeasurementsCache` on remount. Pair with the current
`scrollOffset` to restore exact scroll position after navigation.

Only items the consumer has actually rendered (and thus measured) appear
in the snapshot; unmeasured items will fall back to `estimateSize` on
restore. Returns an empty array if no items have been measured.

```tsx
// Capture state on unmount
const snapshot = virtualizer.takeSnapshot()
const offset = virtualizer.scrollOffset
sessionStorage.setItem('myList', JSON.stringify({ snapshot, offset }))

// Restore on remount
const saved = JSON.parse(sessionStorage.getItem('myList') ?? 'null')
useVirtualizer({
  count: items.length,
  estimateSize: () => 50,
  getScrollElement: () => parentRef.current,
  initialMeasurementsCache: saved?.snapshot,
  initialOffset: saved?.offset,
})
```

### `measureElement`

```tsx
measureElement: (el: TItemElement | null) => void
```

Measures the element using your configured `measureElement` virtualizer option. You are responsible for calling this in your virtualizer markup when the component is rendered (eg. using something like React's ref callback prop) also adding `data-index`

Call it each time an item's element mounts, not later. The first ResizeObserver report of an element registered for an item that left the range and came back counts as a first measurement, since its cached size may be out of date. An element registered later (for example only when the user first interacts with it) would apply that rule to an unrelated size change.

```tsx
 <div
  key={virtualRow.key}
  data-index={virtualRow.index}
  ref={virtualizer.measureElement}
  style={...}
>...</div>
```

By default the `measureElement` virtualizer option is configured to measure elements with `getBoundingClientRect()`.

> ⚠️ Give columns that size to their content a fixed width, or a minimum width that fits every row. This applies to a table with `table-layout: auto` and to grid columns sized `auto`, `min-content` or `max-content`. Only the rendered rows decide how wide such a column is, so scrolling changes the column width, which changes how rows wrap and how tall they are, which changes the rendered range again. That layout can't settle, and the list can jump back and forth near the same offset. `table-layout: fixed` or fixed `grid-template-columns` widths break the loop.

### `resizeItem`

```tsx
resizeItem: (index: number, size: number) => void
```

Change the virtualized item's size manually. Use this function to manually set the size calculated for this index. Useful in occasions when using some custom morphing transition and you know the morphed item's size beforehand.

You can also use this method with a throttled ResizeObserver instead of `Virtualizer.measureElement` to reduce re-rendering.

> ⚠️ Please be aware that manually changing the size of an item when using `Virtualizer.measureElement` to monitor that item, will result in unpredictable behaviour as the `Virtualizer.measureElement` is also changing the size. However you can use one of resizeItem or measureElement in the same virtualizer instance but on different item indexes.

### `scrollRect`

```tsx
scrollRect: Rect
```

Current `Rect` of the scroll element.

### `shouldAdjustScrollPositionOnItemSizeChange`

```tsx
shouldAdjustScrollPositionOnItemSizeChange: undefined | ((item: VirtualItem, delta: number, instance: Virtualizer<TScrollElement, TItemElement>) => boolean)
```

Provides fine-grained control over the scroll-position adjustment that fires when an above-viewport item's measured size differs from its estimated size. By default the virtualizer applies this correction only when the user is **not** scrolling backward, which avoids the well-known "items jump while scrolling up" jank. A first measurement is the exception: an item measured for the first time, or the first report of an item rendered again after it left the range, is corrected in both directions, since its previous size may be only an estimate or out of date. Supply this callback only if you want to override that default — for example, to apply corrections during backward scroll, or to skip them in additional scenarios.

This is a virtualizer instance property, not a `VirtualizerOptions` option. Assign it directly on the virtualizer instance after creating the virtualizer:

```tsx
virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (
  item,
  delta,
  instance,
) => {
  return item.start < (instance.scrollOffset ?? 0)
}
```

The callback receives the resized `item`, the size `delta`, and the `instance`; return `true` to apply the scroll adjustment, `false` to skip it.

On iOS WebKit, scroll-position writes are deferred regardless of this callback while a finger is on screen, during momentum-scroll, and during elastic-overscroll bounce. The cumulative delta is flushed in a single write once the scroll settles, preserving iOS's native momentum physics.

On iOS 27 and later a write no longer stops a fling but is overridden by it within a frame, so a `scrollToIndex`, `scrollToOffset` or `scrollToEnd` issued during a fling is written once the fling ends (about 150ms after its last frame) rather than being lost; a drag before then cancels it, a tap does not.

### `isScrolling`

```tsx
isScrolling: boolean
```

Boolean flag indicating if list is currently being scrolled.

### `scrollDirection`

```tsx
scrollDirection: 'forward' | 'backward' | null
```

This option indicates the direction of scrolling, with possible values being 'forward' for scrolling downwards and 'backward' for scrolling upwards. The value is set to null when there is no active scrolling.

### `scrollOffset`

```tsx
scrollOffset: number
```

This option represents the current scroll position along the scrolling axis. It is measured in pixels from the starting point of the scrollable area.

It is a position in the list's layout, and it stays consistent with `getOffsetForIndex`, the argument to `scrollToOffset`, and `initialOffset`: restoring a saved value returns to the same layout position. That is the same item only while the items and sizes before it are unchanged; to restore across changes, pair it with `takeSnapshot()` and `initialMeasurementsCache` as described above, or scroll to the item with `scrollToIndex`.

With [`maxScrollSize`](#maxscrollsize), `scrollOffset` can be larger than the rendered spacer. Use `scrollToOffset` to return to that position.

While a scroll correction is held, because a write to the element is impossible at that moment (a touch gesture or its momentum on iOS, or the element rubber-banding past an edge), `getVirtualItems()` and `getTotalSize()` describe what is rendered, shifted by the held amount so the rows on screen do not move, while `scrollOffset` keeps the layout position. The hold ends with a single write once the element can take it. Prefer `getVirtualItems()` positions over `item.start - scrollOffset` for where a row sits in the viewport, since that difference is off by the held amount for the length of the gesture or bounce.
