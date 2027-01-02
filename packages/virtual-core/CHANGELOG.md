# @tanstack/virtual-core

## 3.22.6

### Patch Changes

- [#1545](https://github.com/TanStack/virtual/pull/1545) [`e33aadb`](https://github.com/TanStack/virtual/commit/e33aadb0a3b8a42d2ecf8d86895c649cff03d90d) - Keep the current row in place when `gap` changes with `anchorTo: 'end'` and a stable `getItemKey`.

- [#1537](https://github.com/TanStack/virtual/pull/1537) [`833b71a`](https://github.com/TanStack/virtual/commit/833b71ad77d1e1dff8ff2d3de4f0196d8d3bb97f) - refactor(virtual-core): move the attach code and the scroll handler out of `_willUpdate`. No behavior change.

- [#1543](https://github.com/TanStack/virtual/pull/1543) [`7946eab`](https://github.com/TanStack/virtual/commit/7946eabedff253344d4b76f8fb3f1252410ffca0) - Fix three stuck scroll command and correction cases:
  - Allow `reconcileScroll` to rewrite `targetOffset` during `smoothFinishing` when an own adjustment write moved the element without moving the target (leaving external drags and animation frames untouched).
  - Drop unreachable clamped correction retries on commit when the committed sizer already matches the current layout, preventing delayed jumps on later appends while preserving late-sizer retries ([#1258](https://github.com/TanStack/virtual/issues/1258)).
  - Flush waiting held corrections when `reconcileScroll` ends a command so a tap-triggered command that does not move the element (such as `scrollToEnd()` when already at the end on iOS) does not leave `_holdOffset` stranded after closing the touch tail.

- [#1547](https://github.com/TanStack/virtual/pull/1547) [`660b5d3`](https://github.com/TanStack/virtual/commit/660b5d304745e76b01c62a723cd1bc30058dd31e) - Don't write a held scroll correction when the app unmounts, disables the list or changes its scroll element in the `onChange` just before it. The write still called `scrollToFn`, without an element or on the new one, where it cancelled a smooth scroll.

- [#1469](https://github.com/TanStack/virtual/pull/1469) [`f8a3e96`](https://github.com/TanStack/virtual/commit/f8a3e96cc7cbf81f48b2ae3fdaca6b70dcea48b3) - With `lanes > 1`, `getVirtualItemForOffset` now returns the row that covers the offset. It binary searched the rows by `start`, which is only ordered within a lane and goes out of order after a resize, so it could land on a row far from the offset. The `anchorTo: 'end'` prepend anchor and the smooth `scrollToOffset` measurement buffer follow the same lookup.

- [#1513](https://github.com/TanStack/virtual/pull/1513) [`e33a062`](https://github.com/TanStack/virtual/commit/e33a062485be01fa953d549cd7f7fbd54c842edc) - Handle silent DOM-move resets to 0 for `anchorTo: 'end'` lists: scroll back to the end when the list was at the end so it keeps following appends, and render from 0 when the user was reading history. Pending prepend anchors and follow-on-append updates in the same commit are left untouched.

- [#1536](https://github.com/TanStack/virtual/pull/1536) [`39ecaa1`](https://github.com/TanStack/virtual/commit/39ecaa1a894a2cd3281c1bfee924c2dd4cbb2180) - refactor(virtual-core): move the scroll writes, their read-backs and the clamp retry into their own internal module. No behaviour change.

- [#1541](https://github.com/TanStack/virtual/pull/1541) [`bd79012`](https://github.com/TanStack/virtual/commit/bd79012dafc59d8e0087567a8697fbeaa7fdd0e5) - Report `onSettled(true)` for `scrollToOffset` and `scrollBy` when the list gets shorter during the scroll and the element reaches the new end.

- [#1538](https://github.com/TanStack/virtual/pull/1538) [`6b26f41`](https://github.com/TanStack/virtual/commit/6b26f41e6450c6ef83d0caf074f94c79840c6936) - fix(virtual-core): let an app unmount, disable the list or change its scroll element in `onChange` while the list attaches. It threw `Cannot use 'in' operator to search for 'addEventListener' in null` and left an observer behind.

## 3.22.5

### Patch Changes

- [#1515](https://github.com/TanStack/virtual/pull/1515) [`981e0a2`](https://github.com/TanStack/virtual/commit/981e0a230cf5048f33530b9b51ea50b6528dcfb5) - Skip synchronous measurement in `Virtualizer.measureElement` when using the default `measureElement` on elements without `offsetWidth`/`offsetHeight` (such as `SVGElement` and `MathMLElement`), letting `ResizeObserver` deliver the first layout-space size instead of reading `undefined` (`NaN` scroll reset) or a CSS-scaled bounding rect, while keeping the `getBoundingClientRect()` fallback in `measureElement` when `borderBoxSize` is unavailable.

- [#1530](https://github.com/TanStack/virtual/pull/1530) [`952b6be`](https://github.com/TanStack/virtual/commit/952b6bef72c11851fbfe2461729318ff827e5b8e) - Make `getVirtualItems()` cheaper when scrolling changes the visible rows. With a single lane, items that are already built are now read directly instead of through the lazy measurements `Proxy`.

- [#1516](https://github.com/TanStack/virtual/pull/1516) [`fc90412`](https://github.com/TanStack/virtual/commit/fc90412157ab4f1b641ae1799b3167f6f8e2d5d8) - Ensure internal maintenance scroll writes and instant `reconcileScroll` writes pass `behavior: 'instant'` to `scrollToFn` (including custom `scrollToFn` functions and wrappers around `elementScroll`/`windowScroll`) so CSS `scroll-behavior: smooth` does not animate them, while leaving direct `elementScroll`/`windowScroll` calls unchanged.

- [#1532](https://github.com/TanStack/virtual/pull/1532) [`ed71118`](https://github.com/TanStack/virtual/commit/ed71118989dc6239b4ec4a31d636a4598e969541) - refactor(virtual-core): run the scroll writes that wait (a held correction, a clamped one, a queued command) from one place. No behaviour change.

- [#1527](https://github.com/TanStack/virtual/pull/1527) [`489ff47`](https://github.com/TanStack/virtual/commit/489ff476f3e58a63fffdaec16b23baa39ea43b78) - refactor(virtual-core): move the WebKit wheel hold into its own internal module. No behaviour change.

## 3.22.4

### Patch Changes

- [#1519](https://github.com/TanStack/virtual/pull/1519) [`d334b25`](https://github.com/TanStack/virtual/commit/d334b2596230ce3660516fed3cd0bd32880fe50b) - Check scrollend support on the scroll target so that targets without native support still reset isScrolling after the configured delay.

## 3.22.3

### Patch Changes

- [#1512](https://github.com/TanStack/virtual/pull/1512) [`a613bb9`](https://github.com/TanStack/virtual/commit/a613bb972877c87adc0a49bab2dc54488e207691) - Fix the ResizeObserver loop error while scrolling a list with measured rows in a framework that renders in microtasks, such as Vue, Svelte or Lit: rows that such a render mounts are now observed from the next frame, as rows mounted by a synchronous render already were.

- [#1502](https://github.com/TanStack/virtual/pull/1502) [`98eb1a5`](https://github.com/TanStack/virtual/commit/98eb1a5f977892eaa388d1e63c1ce0c3c6ccbf5b) - Center `scrollToIndex(index, { align: 'center' })` in the area that `scrollPaddingStart` and `scrollPaddingEnd` leave free. It subtracted the whole `scrollPaddingStart` and ignored `scrollPaddingEnd`, so the item landed off center next to a sticky header or footer.

- [#1506](https://github.com/TanStack/virtual/pull/1506) [`ac5b977`](https://github.com/TanStack/virtual/commit/ac5b9776d421865e62e01e6a129b71c837e35257) - Render the rows at the top when a scroll element moves in the DOM, for example when React reorders keyed lists. The browser puts a moved element back at 0 without a scroll event, so the list stayed blank until the next scroll. Lists with `anchorTo: 'end'` are unchanged.

- [#1500](https://github.com/TanStack/virtual/pull/1500) [`cf60229`](https://github.com/TanStack/virtual/commit/cf60229e1a17cb9faa1e79d0d5fae26efae74f29) - Do not report `onSettled(true)` for a `scrollToIndex` command whose target was clamped short by a short sizer when a prepend ends it: the prepend retires the command with `reached = false` instead of treating the clamped offset as landed. Unclamped landed commands still report `true` and keep the reader on their row.

## 3.22.2

### Patch Changes

- [#1489](https://github.com/TanStack/virtual/pull/1489) [`b5d7354`](https://github.com/TanStack/virtual/commit/b5d7354f0baf563ac860302f33610d0239315211) - Keep the rendered rows while `useCachedMeasurements` is on and the list is hidden with `display: none`. The scroll element reported a size of 0, which unmounted every row, so the list rendered again when it showed.

- [#1482](https://github.com/TanStack/virtual/pull/1482) [`152e9cc`](https://github.com/TanStack/virtual/commit/152e9cc944e795ab621159f39f93aef9d1a38c1f) - Keep the scroll position when a virtualizer without an `initialOffset` mounts into a scroll element that is already scrolled, instead of writing 0 over it.

- [#1493](https://github.com/TanStack/virtual/pull/1493) [`8e2ff03`](https://github.com/TanStack/virtual/commit/8e2ff03ca3bc0abddf3efe2657f1dde1a61e3a67) - Start from the element's current position when a virtualizer with an `initialOffset` reattaches to the same scroll element after something else scrolled it, instead of writing its old offset back. This fixes window lists in React StrictMode jumping back to the previous page's scroll position after a Next.js navigation.

## 3.22.1

### Patch Changes

- [#1438](https://github.com/TanStack/virtual/pull/1438) [`c36f274`](https://github.com/TanStack/virtual/commit/c36f2748ea4286ae3d1baa639cbac99ec28a9351) - Keep the reading position with `anchorTo: 'end'` when a new `getItemKey` rebuilds the layout and rows above the viewport change size.

## 3.22.0

### Minor Changes

- [#1461](https://github.com/TanStack/virtual/pull/1461) [`09f861e`](https://github.com/TanStack/virtual/commit/09f861e0aaf2e1acc04ab8934d8c4b1d9cacc0e5) - Add a `keepMeasured` option to `measure()`. `measure({ keepMeasured: true })` keeps the measured item sizes and lays out the other items again with the current `estimateSize`.

### Patch Changes

- [#1462](https://github.com/TanStack/virtual/pull/1462) [`3946d03`](https://github.com/TanStack/virtual/commit/3946d0383fee1b18af1ae95d2620ba0138d1ac91) - With `anchorTo: 'end'`, stop rebuilding the whole layout for every resized row in a single-lane list. A resize now reads the at-end state, the scroll correction and the row's current start from the pending resizes. A prepend that arrives before those resizes are built keeps the row at the scroll offset in place, also when `getItemKey` already returns the new keys.

- [#1463](https://github.com/TanStack/virtual/pull/1463) [`4e956c2`](https://github.com/TanStack/virtual/commit/4e956c2f4e363fe592e1c7636b242c7cbbb0a084) - With `laneAssignmentMode: 'measured'`, cache each item's lane by its key, like its size, so items keep their lanes and the lanes stay level after items are prepended, removed or reordered.

- [#1466](https://github.com/TanStack/virtual/pull/1466) [`1b342ce`](https://github.com/TanStack/virtual/commit/1b342cec3a2c50e117b90508612d3e377fe3d566) - Land `scrollToIndex` on its target when a size correction moves the element and not the target (a row in another lane, or corrections that cancel out at the target), instead of ending off target with `onSettled(false)`. A clamp retry recorded before the command retargets no longer writes over it.

- [#1478](https://github.com/TanStack/virtual/pull/1478) [`3ff5e55`](https://github.com/TanStack/virtual/commit/3ff5e55a4198761f7254b9902a8660093efe78e5) - Stop rebuilding every row after a resized one in a single-lane list. When only row sizes changed since the last layout, the stored offsets are shifted by the size changes, so a resize near the top of a long list no longer walks all rows after it (17 ms to under 1 ms per layout at 1M rows).

- [#1464](https://github.com/TanStack/virtual/pull/1464) [`0c1cfc9`](https://github.com/TanStack/virtual/commit/0c1cfc988316d9932f530067ec804a1b90f5220b) - Fix `scrollOffset` staying above 0 on an end-anchored list that fits its viewport when its rows were measured before the scroll element was attached (rows drawn with `initialRect`) or when `followOnAppend` filled it. Commands to the end, to the first row or to offset 0 now settle at once instead of waiting 5 seconds and reporting `onSettled(false)`.

- [#1465](https://github.com/TanStack/virtual/pull/1465) [`acad66f`](https://github.com/TanStack/virtual/commit/acad66f1dcc433ef4437bbd3cffcc5f2b5ee2708) - Measure the rows a smooth scroll skipped on its way once it stops travelling. Before, rows still mounted when a smooth `scrollToIndex`, `scrollToOffset` or `scrollBy` ended kept their estimated size until they left the range.

## 3.21.1

### Patch Changes

- [#1453](https://github.com/TanStack/virtual/pull/1453) [`b5dc193`](https://github.com/TanStack/virtual/commit/b5dc193fbbabf121bb189ee21256d20273088533) - Keep the fast ResizeObserver batch path when `shouldAdjustScrollPositionOnItemSizeChange` is set, instead of rebuilding the layout for every entry.

- [#1452](https://github.com/TanStack/virtual/pull/1452) [`ba8a6ea`](https://github.com/TanStack/virtual/commit/ba8a6ea8756e16663c43b55a61aac8af31e11de9) - Find a detached row's cache entry by its key instead of scanning every cached element.

- [#1456](https://github.com/TanStack/virtual/pull/1456) [`9e81aac`](https://github.com/TanStack/virtual/commit/9e81aac3c3e6e8795a9be69c277fb57bc57bda2c) - fix(virtual-core): keep the ResizeObserver batch fast path in a multi-lane layout

  In `laneAssignmentMode: 'estimate'` (the default), every lane is cached, so a resize moves only the later items of its own lane. A ResizeObserver batch now reads those shifted starts from the pending resizes, and no longer rebuilds the whole layout for each entry after the scroll moved.

- [#1460](https://github.com/TanStack/virtual/pull/1460) [`ac3748f`](https://github.com/TanStack/virtual/commit/ac3748fbecb42f16068403529ffb8de5fdeeb78e) - Keep the last row in view on `scrollToIndex(last, { align: 'end' })` when content taller than the viewport follows the list in the scroll element.

- [#1447](https://github.com/TanStack/virtual/pull/1447) [`5b3bdcf`](https://github.com/TanStack/virtual/commit/5b3bdcfb33616d7e748a1731aebfdae225ca8ce9) - Report `onSettled(false)` when the list empties during a `scrollToIndex` command.

- [#1451](https://github.com/TanStack/virtual/pull/1451) [`f0b539e`](https://github.com/TanStack/virtual/commit/f0b539efd00cd6a87e2f65b1b40892e913ee4e3d) - Stop the multi-lane range and `getTotalSize` from scanning the whole list when one lane has no items near the viewport.

- [#1455](https://github.com/TanStack/virtual/pull/1455) [`96a9352`](https://github.com/TanStack/virtual/commit/96a9352b93dc903714ea0b9785ff19d79bb77f75) - `scrollToIndex` with `align: 'auto'` lands where it would if the target's size had been known up front, when the target is measured during the scroll and grows past or shrinks into the viewport.

- [#1450](https://github.com/TanStack/virtual/pull/1450) [`426e054`](https://github.com/TanStack/virtual/commit/426e054a4c5d646bceb44217a8b4c24ae422ee60) - Make `takeSnapshot` build items only for measured rows, instead of every row of a large single-lane list.

## 3.21.0

### Minor Changes

- [#1140](https://github.com/TanStack/virtual/pull/1140) [`c5f49ba`](https://github.com/TanStack/virtual/commit/c5f49ba82a267fd2a510cb4dc47f229648c19b87) - Add an optional `TKey` type parameter to `VirtualItem`, `VirtualizerOptions`, `Virtualizer` and the adapters, to narrow the type of `virtualItem.key`, for Vue's `key` or `@types/react` versions that don't accept `bigint` keys, eg. `useVirtualizer<HTMLDivElement, HTMLDivElement, string>(...)`. It's not inferred from `getItemKey`, so existing code keeps the default `Key` type.

### Patch Changes

- [#1445](https://github.com/TanStack/virtual/pull/1445) [`f745afa`](https://github.com/TanStack/virtual/commit/f745afa8a9dd1eb84831f493411d6f7d7d24a8f6) - Keep the last item in view when `scrollToIndex` would scroll past it to the bottom of a taller lane.

## 3.20.0

### Minor Changes

- [#1431](https://github.com/TanStack/virtual/pull/1431) [`c46d55f`](https://github.com/TanStack/virtual/commit/c46d55f6f0dec37e8c37dda2554fddaa20619a82) - Add an `onSettled` option to `scrollToOffset`, `scrollToIndex`, `scrollBy` and `scrollToEnd`. It is called once when that command is over, with `true` when the virtualizer arrived at the target and `false` when the user scrolled, another command replaced it, `cancelScroll()` was called, the scroll element went away or the target was never reached.

  A `scrollToEnd` made on an empty list now goes to the end of rows that arrive before it is over, where it used to stay at the top. A scroll command started from `onChange` during another command's final write is no longer dropped along with it.

  The Marko tags pass it through, accept it on `scrollToEnd`, and report `false` for a command issued before the virtualizer exists.

### Patch Changes

- [#1396](https://github.com/TanStack/virtual/pull/1396) [`7f660bb`](https://github.com/TanStack/virtual/commit/7f660bb651f875005b43dc2fa5b8dd4d46d808f8) - Keep the reading anchor when only `paddingStart` changes under `anchorTo: 'end'`. Content above the items living in the padding (for example a chat's "load earlier messages" header) no longer shifts the reader's rows when its own height changes.

- [#1397](https://github.com/TanStack/virtual/pull/1397) [`b1c8aec`](https://github.com/TanStack/virtual/commit/b1c8aecbf01c276c740cd4868d9667995662181b) - Fix two corrections that the browser clamps without a scroll event leaving `scrollOffset` wrong:
  - A correction past the top. The recorded write now matches the clamp, as `scrollOffset` already did, and so does an offset command's target, so a command in flight is no longer left waiting for a scroll event that will not come or for a position below 0.
  - A correction on a list that fits its viewport, where the only position is 0. `scrollOffset` used to keep the clamped target until an unrelated scroll event. It is now set to 0 once the sizer is committed, with a notify, and a later command to 0 no longer waits for a scroll event that cannot come.

- [#1437](https://github.com/TanStack/virtual/pull/1437) [`39e7413`](https://github.com/TanStack/virtual/commit/39e74132ebc8a0c20437b5f78e675c5d462a993a) - Correct the scroll position for a row that changed size while it was out of the range. When such a row is rendered again, its first ResizeObserver report now counts as a first measurement, so a size change above the viewport is compensated also while scrolling backward, and the rows below it no longer jump.

## 3.19.18

### Patch Changes

- [#1426](https://github.com/TanStack/virtual/pull/1426) [`f0e4273`](https://github.com/TanStack/virtual/commit/f0e4273c94555a2a7f7b5491583ac43ce8b05177) - `scrollToIndex` with `align: 'auto'` now shows the start of an item larger than the viewport, like `scrollIntoView({ block: 'nearest' })`, and doesn't move when the item already fills the viewport. Before, it aligned the end of the item to the bottom of the viewport, so its top was out of view.

- [#1425](https://github.com/TanStack/virtual/pull/1425) [`4c7bc6a`](https://github.com/TanStack/virtual/commit/4c7bc6ab3e23f80e5ee7312b7f7a09e945ac4a38) - Record the size of an item measured at exactly its estimate. It was only cached when it differed from the estimate, so a later resize of that item was handled as its first measurement: an item spanning the top of the viewport moved the scroll position by its growth, and the synchronous `measureElement` path read the DOM size again on every render.

- [#1427](https://github.com/TanStack/virtual/pull/1427) [`81d7767`](https://github.com/TanStack/virtual/commit/81d7767d09551f754bcb015ddee7b0d545679f50) - Restore each item's lane from `initialMeasurementsCache` when `lanes` is above 1. Only the sizes were restored, so in the default `laneAssignmentMode: 'estimate'` the lanes were picked again from the measured sizes, and a `takeSnapshot()` restored into a different layout than the one it was taken from.

- [#1429](https://github.com/TanStack/virtual/pull/1429) [`b5d5bf5`](https://github.com/TanStack/virtual/commit/b5d5bf53f74b1127e9741b0fae868ac7238786ed) - Support `isRtl` on horizontal window virtualizers. In a `dir="rtl"` document `window.scrollX` is 0 at the start and negative towards the end, like an RTL element's `scrollLeft`, but the window was read and written as is: scrolling never advanced the range and `scrollToIndex`, `scrollToOffset` and `scrollBy` were clamped to the start. The window offset is now negated under `isRtl`, as for elements, and so is the `window.scrollX` the window virtualizers read for their default `initialOffset`.

## 3.19.17

### Patch Changes

- [#1423](https://github.com/TanStack/virtual/pull/1423) [`264aba1`](https://github.com/TanStack/virtual/commit/264aba1c96baf1086d79b466bbf495536db55607) - Keep observing an element that `measureElement` receives under a new key. When rendered rows were reordered and a DOM node came back with another row's index (or `getItemKey` returned a different key for its index), the node could be unobserved while still mounted, so later size changes never reached the virtualizer and its key kept the other row's size. The node is now moved to its new key and re-observed, so the `ResizeObserver` reports its size for that key.

- [#1417](https://github.com/TanStack/virtual/pull/1417) [`181257e`](https://github.com/TanStack/virtual/commit/181257e734ca8df0c32e53f4ae41c648957508b7) - Read a row's index attribute in a microtask when `measureElement` gets a row that is not attached yet and has no index. Solid calls the ref before its render effects set `data-index`, so the row was skipped with a "Missing attribute" warning and never measured. The warning is still logged when the attribute is missing after that.

- [#1420](https://github.com/TanStack/virtual/pull/1420) [`ff96797`](https://github.com/TanStack/virtual/commit/ff967974a7b906cb9e483ffafde89f585f8149a6) - Fix `resizeItem()` called after `measure()` and before the next layout read: it now measures against the cleared layout, so rows above it no longer keep their old sizes and a size equal to the cleared one is no longer dropped.

## 3.19.16

### Patch Changes

- [#1413](https://github.com/TanStack/virtual/pull/1413) [`09ee96c`](https://github.com/TanStack/virtual/commit/09ee96c33f19b146f19bdc5cd4e5b9414dbebca1) - Fix the ResizeObserver loop error when the scroll element shrinks in a framework that removes rows without clearing their refs, such as Solid: rows that a render detaches inside the scroll element's ResizeObserver delivery are now unobserved before the browser delivers again.

## 3.19.15

### Patch Changes

- [#1409](https://github.com/TanStack/virtual/pull/1409) [`f78d04a`](https://github.com/TanStack/virtual/commit/f78d04a7af537c4b14de79d11ca4750e0ed01266) - Fix a scroll command stopping short of a target near the top while a scroll correction is held (iOS touch, or a bounce). For example, `scrollToIndex(0)` right after a tap that grew a row above the viewport ended the size of that growth below the top. The held correction is now written first, then the command.

- [#1412](https://github.com/TanStack/virtual/pull/1412) [`5a6a279`](https://github.com/TanStack/virtual/commit/5a6a279dfd1856a4a33794d75504f52a60cb828f) - Fix the ResizeObserver loop error when a list shrinks in a framework that renders in a microtask, such as Vue: a row that the framework detaches right after it clears the row's ref is now unobserved before the browser delivers again.

## 3.19.14

### Patch Changes

- [#1403](https://github.com/TanStack/virtual/pull/1403) [`38ca5d9`](https://github.com/TanStack/virtual/commit/38ca5d9cf968f4d9581509bd553c4aee2fdafc78) - Use the current layout when deciding whether an item resize should adjust the scroll position after layout options change.

- [#1400](https://github.com/TanStack/virtual/pull/1400) [`d40d8c8`](https://github.com/TanStack/virtual/commit/d40d8c8fd584b0db9fedbdef4f1fc961e65b380d) - Fix wheel scrolling in WebKit dropping wheel events, or the reader's place, when rows are measured or prepended on the way. Scroll corrections are now held for 150ms after a wheel event and written when the wheel rests, or when the element reaches the top of the list. A write at the top of the list can still cost a wheel event or two.

- [#1395](https://github.com/TanStack/virtual/pull/1395) [`4f32cb3`](https://github.com/TanStack/virtual/commit/4f32cb3168dc3beaa30c91535466d6c0d3844e31) - Pass the virtualizer to `initialOffset` when it is a function. The Lit and Svelte window virtualizers use it to read the current `horizontal` option, so a list whose axis changed while `enabled: false` starts from the correct window scroll position when it is enabled again. The Marko tags accept the same callback type.

## 3.19.13

### Patch Changes

- [#1391](https://github.com/TanStack/virtual/pull/1391) [`df00c7f`](https://github.com/TanStack/virtual/commit/df00c7f30ddff82d322e58a51860172550dba51b) - Apply `initialMeasurementsCache` only once. A list whose `count` went to 0 and back re-applied the snapshot's sizes over the sizes its rows had been measured at since mount.

- [#1393](https://github.com/TanStack/virtual/pull/1393) [`c8ec72d`](https://github.com/TanStack/virtual/commit/c8ec72d15cb0bf91dd61d27f4470896beeebf481) - Rebuild the layout once per ResizeObserver batch instead of once per entry after a scroll adjustment. Dragging the scrollbar on large lists with measured rows no longer drops frames.

## 3.19.12

### Patch Changes

- [#1380](https://github.com/TanStack/virtual/pull/1380) [`23026e2`](https://github.com/TanStack/virtual/commit/23026e2b93c076a0c5cd48985890c26be3520697) - Preserve start and end padding for empty lists with a nonzero scroll margin.

- [#1377](https://github.com/TanStack/virtual/pull/1377) [`b0132f7`](https://github.com/TanStack/virtual/commit/b0132f7940a2eeac8622aa4d50b3147bcf85f1df) - Keep the lane of a row measured at exactly its estimate in `laneAssignmentMode: 'measured'`. Such a row never had its lane cached, so a row growing above it could move it to another lane.

- [#1376](https://github.com/TanStack/virtual/pull/1376) [`508bf45`](https://github.com/TanStack/virtual/commit/508bf45ec674cf83ed68678615e7e9f767a043ad) - `scrollToIndex` and `scrollToEnd` no longer stop short of a target that moved while they settled: the report of the virtualizer's own write at rest (a size correction, or a write the browser clamped) is no longer read as the user scrolling away. This applies to `scrollend` with `useScrollendEvent: true`, and to the debounced fallback in the default mode when the next frame is slow. With `anchorTo: 'end'`, rows prepended once a `scrollToIndex` has landed end the command in either mode, so the view stays on the rows it showed rather than moving to the row the index names in the new list.

- [#1372](https://github.com/TanStack/virtual/pull/1372) [`54a3f7d`](https://github.com/TanStack/virtual/commit/54a3f7d3cc32b373187b3802d81cb4b24ae08b0b) - Render only the last rows of a list that is above the viewport in a shared scroll element. The scroll offset is capped at the end of the scroll element, the list's end plus the content after it, rather than at the list's end, so a list that has the element to itself is capped as before.

## 3.19.11

### Patch Changes

- [#1363](https://github.com/TanStack/virtual/pull/1363) [`acaef5e`](https://github.com/TanStack/virtual/commit/acaef5ef7fc2ed86f10fad660b2e21c9285027b5) - fix(virtual-core): compute `getOffsetForIndex` (and the first write of `scrollToIndex`) from the current measurements, not from those of the last render

- [#1291](https://github.com/TanStack/virtual/pull/1291) [`bd08fe5`](https://github.com/TanStack/virtual/commit/bd08fe5b4e798fb12f54ba1e28d31f15482e43a6) - Fix programmatic scrolling in horizontal RTL elements by converting logical offsets, including measurement adjustments, to negative DOM scroll offsets.

## 3.19.10

### Patch Changes

- [#1351](https://github.com/TanStack/virtual/pull/1351) [`9d7ff67`](https://github.com/TanStack/virtual/commit/9d7ff6781767f1b9ea30ef69f42d72d8524ab75d) - Keep a full viewport of rows in the range when the scroll offset is past the end of the list, as it is after the list shrinks and before the element reports its clamped position.

## 3.19.9

### Patch Changes

- [#1347](https://github.com/TanStack/virtual/pull/1347) [`35ad56d`](https://github.com/TanStack/virtual/commit/35ad56db40da52b9c43f226ca60c8267cf1d4c53) - fix(virtual-core): stop a touch fling for a command issued during it on Android too

- [#1348](https://github.com/TanStack/virtual/pull/1348) [`979c1b4`](https://github.com/TanStack/virtual/commit/979c1b46e0b32e3cdfbe634484b9a95b6b5a191e) - Avoid ResizeObserver loop errors when a synchronous resize render mounts or unmounts rows. Measure new rows immediately, defer their observation until the next frame, and stop observing detached rows before delivery ends.

## 3.19.8

### Patch Changes

- [#1340](https://github.com/TanStack/virtual/pull/1340) [`2343004`](https://github.com/TanStack/virtual/commit/23430040447e24bcfdd9665bd6b6c67d8fefd0ea) - fix(virtual-core): account for scrollMargin when deciding the viewport is at the end

## 3.19.7

### Patch Changes

- [#1335](https://github.com/TanStack/virtual/pull/1335) [`887e971`](https://github.com/TanStack/virtual/commit/887e97172207c28d12bf9a0df8a842e261565a42) - fix(virtual-core): cancel stale anchor work on explicit scroll

- [#1337](https://github.com/TanStack/virtual/pull/1337) [`5d51f1d`](https://github.com/TanStack/virtual/commit/5d51f1d972c8c22b9cb0b767741a9c544bd89299) - fix(virtual-core): hold a clamped compensation retry while a touch owns the scroll

## 3.19.6

### Patch Changes

- [#1326](https://github.com/TanStack/virtual/pull/1326) [`05bb4d3`](https://github.com/TanStack/virtual/commit/05bb4d3e75359442e7a650f1814bd496e382bc3d) - Measure the scroll viewport using client dimensions so borders and scrollbars do not obscure end-aligned items.

## 3.19.5

### Patch Changes

- [#1330](https://github.com/TanStack/virtual/pull/1330) [`56b2a63`](https://github.com/TanStack/virtual/commit/56b2a63d2336907659d87125b072fa11e4ac9046) - fix(virtual-core): keep an instant scroll command clamped at a max the sizer committed outside a row resize

  Before an instant scroll command's write is reported, the browser can clamp it at a smaller scroll max that the sizer moves to without a row resize: an append or prepend, `measure()`, or a resize the sizer had not committed when the command was written. The virtualizer now also records the max at each commit, so such an event is read as its own clamped write and the command lands. A clamped write reported with `isScrolling` false is now written again too.

- [#1329](https://github.com/TanStack/virtual/pull/1329) [`d2c7911`](https://github.com/TanStack/virtual/commit/d2c7911d6b749aaa47e9aab1dc10125040363bd0) - fix(virtual-core): keep an instant scroll command when the browser clamps its write before rows grow back

  Rows measured right after an instant `scrollToEnd()` (or `scrollToIndex`) can first shrink the sizer below the written position and then grow it again in the same task. The browser clamps the write to the smaller max, and the scroll event reports that position. It was read as the user scrolling away, so the command was cancelled and the list stopped short of the end (a chat opened with `estimateSize` larger than its rows). The virtualizer now follows the scroll max through those measurements and reads such an event as its own clamped write, so the command retargets and lands at the end.

- [#1324](https://github.com/TanStack/virtual/pull/1324) [`9c762fe`](https://github.com/TanStack/virtual/commit/9c762fe49021b602b1109e471ba38e3065cba5b5) - fix(virtual-core): scroll commands and corrections that stalled or were lost ([#1307](https://github.com/TanStack/virtual/issues/1307))
  - On iOS 27 and later a `scrollTop` write no longer stops a fling but is overridden by it within a frame. A `scrollToIndex`, `scrollToOffset` or `scrollToEnd` issued during a fling now waits for the fling to end instead of being lost. The user taking over before then cancels it: a drag, a second flick, or a finger stopping the fling (iOS reports none of these with touch events while the fling runs). Corrections keep being held through the gesture as on every version.
  - `scrollToOffset` / `scrollBy`: a row above the viewport growing after the write's read-back moved the element off the fixed target, and the command kept reconciling until the 5s safety valve. The target now moves with the correction.
  - A prepend (`anchorTo: 'end'`) before the read-back of a scroll command was anchored against the stale offset and written over the command. It is now left to reconcile, like a resize in that window.
  - A scroll event between the prepend's options change and the adapter's commit no longer loses the anchor (one blank frame when the element could not be written by commit time).
  - A command's write clamped by a sizer that shrank below it before the read-back no longer reads as a user scroll; the command reaches its fresh target.

- [#1332](https://github.com/TanStack/virtual/pull/1332) [`6789f7a`](https://github.com/TanStack/virtual/commit/6789f7affc32c3fe77d8ed5b3b9d7c274d158be9) - fix(virtual-core): on iOS 27 and later, a scroll command issued during a fling takes effect at once

  A `scrollToIndex`, `scrollToOffset` or `scrollToEnd` issued during a fling waited for the fling to end, so a button outside the list (such as "jump to latest") did nothing until the list stopped. The command now stops the fling by hiding the scroll element's overflow for two frames, then restores the element's own inline value and writes. The user taking over before the write still cancels the command.

- [#1325](https://github.com/TanStack/virtual/pull/1325) [`77cb05e`](https://github.com/TanStack/virtual/commit/77cb05eef131699bcef0f0a5877b60503e54a366) - refactor(virtual-core): move the iOS touch gesture tracking into its own internal module. One fix along the way: changing the scroll element no longer carries over a pending iOS late-fling window, which could defer corrections on the new element for 150ms.

- [#1318](https://github.com/TanStack/virtual/pull/1318) [`4a1a4fd`](https://github.com/TanStack/virtual/commit/4a1a4fdae1fa86cdda6603194876399f6651630d) - fix(virtual-core): on iOS, defer scroll corrections only for touch-driven scrolls (a finger down, or the momentum after it), so a programmatic landing like `scrollToOffset` compensates before paint instead of snapping later

- [#1319](https://github.com/TanStack/virtual/pull/1319) [`3c61b6e`](https://github.com/TanStack/virtual/commit/3c61b6e30723e6af24d375ea1c5221d12a2e894d) - fix(virtual-core): hold a scroll correction the element cannot take instead of writing it ([#1287](https://github.com/TanStack/virtual/issues/1287))

  A prepend's anchor delta or an above-viewport size change that lands while a `scrollTop` write is impossible (iOS during a touch gesture or its momentum tail, any WebKit while the element is rubber-banding past an edge) is now held: `scrollOffset` carries the corrected position, the rows and the total size are exposed shifted back by the held amount so every adapter keeps the reader's row where it is, and one write moves the element once a write is possible. Before, the write was discarded during the bounce on desktop Safari (the bounce stalled with the new rows and a blank top on screen), and on iOS the new rows showed through the bounce and snapped back at the flush.

- [#1324](https://github.com/TanStack/virtual/pull/1324) [`9c762fe`](https://github.com/TanStack/virtual/commit/9c762fe49021b602b1109e471ba38e3065cba5b5) - refactor(virtual-core): simplify the scroll-correction state (no behaviour change)
  - A scroll event is classified once (spurious re-emit, our own write's read-back, a clamped read-back or echo, or external) before the handler acts on it, a scroll command waiting for the iOS 27 momentum tail is a phase of its own, and the iOS touch gesture tracks a single `moved` flag.
  - `scrollAdjustments` is deprecated: a correction is folded into `scrollOffset` at once, so it is always 0. Read `scrollOffset` alone; the getter stays.
  - One edge case changes: corrections made while `enabled: false` used to accumulate, and a correction made after re-enabling but before the next update was added on top of them. They are no longer carried over.

## 3.19.4

### Patch Changes

- [#1320](https://github.com/TanStack/virtual/pull/1320) [`269e8ed`](https://github.com/TanStack/virtual/commit/269e8ed12db0b9ce55543da5b0bb1082a6296aac) - fix(virtual-core): with `useAnimationFrameWithResizeObserver`, request frames from the scroll element's window instead of the global one, and cancel frames still queued on cleanup, so a list rendered into another window does not stall while the opener is minimized or occluded

## 3.19.3

### Patch Changes

- [#1316](https://github.com/TanStack/virtual/pull/1316) [`f211d3a`](https://github.com/TanStack/virtual/commit/f211d3a64de6cbdd85469c9b97959db65df32eb6) - refactor(virtual-core): simplify the scroll-correction state: a scroll write is tracked until its read-back as one record, the iOS touch gesture as one record, the pending prepend anchor as a tagged record, and every scroll command starts through one entry point (no behaviour change, with two exceptions: a second `touchend`/`touchcancel` inside the post-touch grace window now restarts the window instead of leaving the first timer to end it early, and after the scroll element is swapped or the virtualizer disabled, a write to the old element is no longer matched to the new element's first scroll report). `scrollAdjustments` becomes a read-only getter with the same value (assigning to it is no longer supported).

## 3.19.2

### Patch Changes

- [#1314](https://github.com/TanStack/virtual/pull/1314) [`3800fb3`](https://github.com/TanStack/virtual/commit/3800fb3e76aa7e86bc8a8eba7ddde84aef3066eb) - fix(virtual-core): treat iOS `touchcancel` like `touchend` so interrupted gestures cannot leave touch state stuck and keep scroll anchoring suppressed

- [#1311](https://github.com/TanStack/virtual/pull/1311) [`cb510cb`](https://github.com/TanStack/virtual/commit/cb510cbb50a3e10eaaa7ff8c3c51f320d1224c79) - refactor(virtual-core): track an in-flight scroll command's lifecycle as one phase instead of several flags (no behaviour change)

## 3.19.1

### Patch Changes

- [#1310](https://github.com/TanStack/virtual/pull/1310) [`7aa34f6`](https://github.com/TanStack/virtual/commit/7aa34f62587aab20938dbc84ba88a25e59552036) - fix(virtual-core): let a user scroll end a non-smooth `scrollToIndex` before reconcile has seen it land, so a later measurement no longer pulls the user back to the old target

- [#1309](https://github.com/TanStack/virtual/pull/1309) [`e7a0a92`](https://github.com/TanStack/virtual/commit/e7a0a92e4bec5ecd0a37659e951c8e8ff72e0207) - fix(virtual-core): leave resizes measured before a scroll command's write is read back to reconcile, so an upward `scrollToIndex` no longer jumps back and stalls until the safety valve, and build `scrollBy` on a just-written offset

## 3.19.0

### Minor Changes

- [#1302](https://github.com/TanStack/virtual/pull/1302) [`92c697f`](https://github.com/TanStack/virtual/commit/92c697f7b9c5189137b14f0b0fb41a29eddedbc6) - fix(virtual-core): keep lanes aligned after changing `lanes` with `measureElement` ([#1036](https://github.com/TanStack/virtual/issues/1036))
  - `overscan` now counts whole rows when `lanes > 1`, so every lane renders (and measures) the same number of extra items. This renders more items than before: `lanes: 4, overscan: 2` now adds 8 items on each side instead of 2. `Range` gains an optional `lanes` field that `defaultRangeExtractor` reads; a custom `rangeExtractor` gets row overscan only if it delegates to `defaultRangeExtractor`.
  - A ResizeObserver callback now measures all of its entries before notifying, so a synchronous re-render can no longer unmount part of a row before it is measured.

### Patch Changes

- [#1305](https://github.com/TanStack/virtual/pull/1305) [`28a2174`](https://github.com/TanStack/virtual/commit/28a21741bcc5055bbda9891655630989dc6b7517) - fix(virtual-core): don't replay iOS-deferred size corrections after an in-flight `scrollToIndex` lands

## 3.18.0

### Minor Changes

- [#1300](https://github.com/TanStack/virtual/pull/1300) [`43675bc`](https://github.com/TanStack/virtual/commit/43675bc42e3043cb2cea4dba015df077d9813602) - feat(virtual-core): add `cancelScroll()` to stop an in-flight `scrollToIndex` / `scrollToOffset` / `scrollBy` / `scrollToEnd` from correcting toward its target, so a user gesture can take over the viewport ([#1285](https://github.com/TanStack/virtual/issues/1285))

### Patch Changes

- [#1276](https://github.com/TanStack/virtual/pull/1276) [`9df47a3`](https://github.com/TanStack/virtual/commit/9df47a3215f3fb3d182442316d058e2a96696e4f) - Fix `scrollToIndex(last, { align: 'end' })` overshooting the last item by `paddingEnd`; it now respects `scrollPaddingEnd` like other end-aligned items. To scroll to the very bottom including `paddingEnd`, use `scrollToEnd()`.

- [#1293](https://github.com/TanStack/virtual/pull/1293) [`c644f10`](https://github.com/TanStack/virtual/commit/c644f1096c9f4d8221d92862afdc9316b17df62a) - fix(virtual-core): don't cache a 0 size when `measureElement` receives a node that isn't attached to the document yet

- [#1294](https://github.com/TanStack/virtual/pull/1294) [`2a631f4`](https://github.com/TanStack/virtual/commit/2a631f46f4366227533f45604af3db8e60deb70f) - Keep scrollToIndex reconciliation active until pending ResizeObserver measurements can update its target, including when useAnimationFrameWithResizeObserver is enabled. Respect an external scroll away from a reached target during this settling period.

## 3.17.11

### Patch Changes

- [#1284](https://github.com/TanStack/virtual/pull/1284) [`06d1b6b`](https://github.com/TanStack/virtual/commit/06d1b6bf8f61f203556a8fb21a6639600c9751a0) - Read the current scroll offset when the debounced scroll-end fallback fires so measurement adjustments made since the last browser scroll event are not overwritten by stale state.

- [#1248](https://github.com/TanStack/virtual/pull/1248) [`2c0a0ea`](https://github.com/TanStack/virtual/commit/2c0a0ea101c360ea15832c060008aa163cae2f7c) - Keep a travelling smooth `scrollToIndex` alive when content is prepended. With `anchorTo: 'end'`, the prepend anchor sync wrote `scrollTop` instantly, which cancelled the browser's smooth animation and left the scroll stranded partway; Chromium drops a smooth request re-issued right after such a cancel, so it could not be resumed. The sync is now skipped while a smooth programmatic scroll is still in flight, and the animation continues to its recomputed target. A smooth scroll that has already landed still receives the anchor sync.

## 3.17.10

### Patch Changes

- [#1272](https://github.com/TanStack/virtual/pull/1272) [`ab3278c`](https://github.com/TanStack/virtual/commit/ab3278cbe7b9a895ecdde263ad3c55c868b85d74) - Keep an end-pinned virtualizer following appended items when older items are trimmed in the same update and the item count does not increase. Recognize ordered, overlapping windows while preserving reading anchors for users who have scrolled away from the end.

  Preserve item keys in the lazy measurement cache so a stable `getItemKey` callback reading mutable data cannot change the identity of previously measured rows.

## 3.17.9

### Patch Changes

- [#1260](https://github.com/TanStack/virtual/pull/1260) [`4a0adf3`](https://github.com/TanStack/virtual/commit/4a0adf3e3ba46968e0e6ba66471253e467babe55) - Recover the bottom pin when the browser clamps an end-anchored scroll compensation write. `resizeItem` compensates a size change by writing `scrollTop` before the consumer has committed the new total size, so when the grown item does not itself extend the scroll range the browser clamps the write to the old maximum and the viewport is left short of the end with no scroll event to correct it. Two cases hit this: `paddingEnd > 0` with a growing last item, where the overflowing item only extends `scrollHeight` to its own end and the clamp lands exactly `paddingEnd` short ([#1258](https://github.com/TanStack/virtual/issues/1258)); and a row above the last one growing while the last row keeps its size, under `directDomUpdates` ([#1266](https://github.com/TanStack/virtual/issues/1266)). A compensation write whose target exceeds the scroll maximum at write time is now recorded as clamped and re-issued once the sizer has grown — right after `notify` for consumers that size the container synchronously in `onChange`, and from `_willUpdate` for consumers that size it during a render. The clamped read-back keeps the retry pending; any other scroll event cancels it, so a user reading history is never yanked.

## 3.17.8

### Patch Changes

- [#1256](https://github.com/TanStack/virtual/pull/1256) [`a0a411e`](https://github.com/TanStack/virtual/commit/a0a411e06f7334a063422de35d59b12b264b3573) - Cancel the pending `isScrolling` reset when a scroll observer is torn down, and reset `isScrolling` and `scrollDirection` in `cleanup()` so they don't stay stuck after the scroll element changes or is removed.

- [#1246](https://github.com/TanStack/virtual/pull/1246) [`d2cf98b`](https://github.com/TanStack/virtual/commit/d2cf98beea1696c7187c06b57c9e724d1957963c) - Ignore connected measurement nodes whose indexes are outside the current item count.

## 3.17.7

### Patch Changes

- [#1239](https://github.com/TanStack/virtual/pull/1239) [`a5417b4`](https://github.com/TanStack/virtual/commit/a5417b4b0d3c82876747bb9635db7239c28d3e44) - Fix a one-frame viewport jump when above-viewport rows resize while scrolling up ([#1227](https://github.com/TanStack/virtual/issues/1227)). `resizeItem` writes `scrollTop` synchronously inside the ResizeObserver callback to compensate for the size change, but then notified asynchronously — so the browser could paint a frame with the new `scrollTop` and the old item transforms, making the content jerk by the resize delta and snap back. When a compensation actually moves the scroll position, `resizeItem` now notifies synchronously so the transform commit lands in the same paint as the scroll write. Resizes that don't move the scroll position (below-fold measurements, iOS-deferred adjustments) keep the cheaper async notify.

## 3.17.6

### Patch Changes

- [#1236](https://github.com/TanStack/virtual/pull/1236) [`7ae32b5`](https://github.com/TanStack/virtual/commit/7ae32b55887fd044a48c788546cd940279b338e0) - Stop the default scroll-adjustment heuristic from drifting the viewport when a viewport-spanning item grows. Previously any item whose top sat above the fold (`itemStart < scrollOffset`) had its size delta compensated on every re-measure — including a streaming chat message that spans the fold and grows at its bottom, dragging `scrollTop` downward token by token ([#1218](https://github.com/TanStack/virtual/issues/1218)). Re-measurements now only compensate items that are _entirely_ above the fold (`itemStart + itemSize <= scrollOffset`); growth below the anchor point leaves the scroll position untouched. First measurements (estimate→actual) still compensate any above-fold item, and a custom `shouldAdjustScrollPositionOnItemSizeChange` still overrides the default.

## 3.17.5

### Patch Changes

- [#1230](https://github.com/TanStack/virtual/pull/1230) [`1e3b908`](https://github.com/TanStack/virtual/commit/1e3b908705e04e45be2615f2277580cb09f5cdef) - Clamp the tracked `scrollOffset` at 0 when applying end-anchor measurement compensation and when re-anchoring in `setOptions`. Previously, with `anchorTo: 'end'` and content shorter than the viewport, items measuring smaller than their estimates drove the tracked offset negative with no scroll event to ever correct it — `getDistanceFromEnd()` reported a permanent phantom distance and iOS deferred measurement corrections stayed wedged forever.

- [#1235](https://github.com/TanStack/virtual/pull/1235) [`7dcfc07`](https://github.com/TanStack/virtual/commit/7dcfc07b877479697124157d3124c09537b87a75) - Stop iOS-deferred scroll adjustments from replaying stale deltas after the position is already correct ([#1233](https://github.com/TanStack/virtual/issues/1233)). On iOS WebKit the end-anchored virtualizer defers scroll compensation while the scroller is live and replays it once settled, but two cases replayed a delta whose premise no longer held:
  - Absolute scroll commands (`scrollToOffset` / `scrollToIndex` / `scrollToEnd`) derive their target from current measurements, so a pending deferred delta is already stale — it now invalidates the deferral instead of letting it replay and shift the list off the just-established position. Relative commands (`scrollBy`) keep the deferral.
  - At the end clamp with `anchorTo: 'end'`, a row above the viewport re-measuring smaller lets the browser clamp `scrollTop` onto the new bottom (already the correct position); the flush now drops the stale negative compensation instead of replaying it and lifting the view off the bottom. Positive deltas still replay, since content growth above does not clamp.

## 3.17.4

### Patch Changes

- [#1224](https://github.com/TanStack/virtual/pull/1224) [`6cbecd8`](https://github.com/TanStack/virtual/commit/6cbecd887df56faaee3b6a81a1aae8049de0671e) - Improve multi-lane virtualization performance: replace the backward scan in getMeasurements with an incremental per-lane argmin (O(lanes) shortest-lane lookup). Placement output is unchanged and the single-lane fast path is untouched.

- [#1223](https://github.com/TanStack/virtual/pull/1223) [`d49cc52`](https://github.com/TanStack/virtual/commit/d49cc526fe248be7b5ad97ec6ac814db8271b0d0) - Made gap option changes invalidate measurements

- [#1220](https://github.com/TanStack/virtual/pull/1220) [`cf7834d`](https://github.com/TanStack/virtual/commit/cf7834daade953fea5dfd2ab5685c15771ca300a) - Reset iOS gesture/deferral state in `cleanup()` so it no longer leaks across scroll element swaps.

## 3.17.3

### Patch Changes

- [#1206](https://github.com/TanStack/virtual/pull/1206) [`767ead4`](https://github.com/TanStack/virtual/commit/767ead46e4fab761fd6e15bcf281486042723152) - Cut per-scroll-frame allocations on the default `lanes === 1` path. Range computation previously allocated an options object and two closures on every scroll event; it now does the same work allocation-free, reducing GC pressure during continuous scroll.

- [#1212](https://github.com/TanStack/virtual/pull/1212) [`bc8643b`](https://github.com/TanStack/virtual/commit/bc8643b7579e10e512654f58269de13d98b48781) - Don't latch a scroll direction from the read-back of the virtualizer's own adjustment write

  `applyScrollAdjustment` folds the pending adjustment into `scrollOffset` eagerly, so the browser's scroll event for that write arrives at exactly the held offset. The scroll-direction computation treated that equality as `'backward'`, which made the default `shouldAdjustScrollPositionOnItemSizeChange` skip above-viewport re-measure compensation for the rest of the `isScrollingResetDelay` window — so during multi-frame reflows (e.g. a side pane's width animation re-wrapping rows while scrolled up) most frames went uncompensated and the viewport drifted. An event at the held offset carries no direction information, so the direction now stays unchanged in that case; real gestures always move the offset and still latch normally.

## 3.17.2

### Patch Changes

- [#1208](https://github.com/TanStack/virtual/pull/1208) [`b04f9ee`](https://github.com/TanStack/virtual/commit/b04f9ee48f0812e89156c1dac1fa58277cc32464) - Skip redundant scroll events at unchanged offset

- [#1209](https://github.com/TanStack/virtual/pull/1209) [`37be284`](https://github.com/TanStack/virtual/commit/37be28427ba52399ce8884e0006933e83f2645e9) - Sync `scrollOffset` in `applyScrollAdjustment` so end-anchored streaming resize isn't lost to browser clamp

  With `anchorTo: 'end'` and a dynamically growing last item (token streaming), `resizeItem` writes the scroll adjustment to `scrollTop` before the consumer has grown the sizer, so the browser clamps the write and no scroll event fires. `scrollOffset` stayed stale, the next tick's `wasAtEnd` check failed, and the viewport drifted away from the end. This fix carries the intended target in `scrollOffset` (zeroing `scrollAdjustments`) the same way the prepend path in `setOptions` does, so the next `getVirtualDistanceFromEnd()` reads the post-adjustment position.

## 3.17.1

### Patch Changes

- [#1199](https://github.com/TanStack/virtual/pull/1199) [`ef69ea3`](https://github.com/TanStack/virtual/commit/ef69ea31738caa2819142e922efa03d3c408e25c) - Fix "items jump while scrolling up": the default scroll-adjustment predicate now compensates scrollTop on the first measurement of an above-viewport item even while scrolling backward (the estimate→actual delta must be absorbed), and only skips compensation for re-measurements during backward scroll to avoid the cascading jank

## 3.17.0

### Minor Changes

- [#1186](https://github.com/TanStack/virtual/pull/1186) [`fbf3bdb`](https://github.com/TanStack/virtual/commit/fbf3bdbe38a2b1bf22c65a89752b7b9c07a77266) - Add `useCachedMeasurements` option to skip DOM measurement when the list is hidden (e.g. `display: none`). When enabled, the default `measureElement` returns the cached size or `estimateSize` fallback instead of reading the DOM, preventing ResizeObserver from resetting measurements to zero.

### Patch Changes

- [#1183](https://github.com/TanStack/virtual/pull/1183) [`c0b84c8`](https://github.com/TanStack/virtual/commit/c0b84c83f03de1244649f9838a408faf75ed29c9) - Skip synchronous DOM read (offsetWidth/offsetHeight) in default measureElement when a cached size already exists, reducing layout reflow on re-renders

## 3.16.1

### Patch Changes

- Eagerly adjust scrollOffset on prepend to prevent one-frame jump with anchorTo: 'end' ([#1176](https://github.com/TanStack/virtual/pull/1176))

  When items are prepended with `anchorTo: 'end'` and dynamic sizes, the virtualizer would compute the wrong visible range for one frame (using stale estimate-based positions) and then correct in the next frame via `_willUpdate`, producing a visible jump. This fix eagerly adjusts `scrollOffset` in `setOptions` during the render pass so `calculateRange`/`getVirtualItems` return the correct items immediately.

## 3.16.0

### Minor Changes

- Add end-anchored virtualization support for chat, logs, and reverse feeds. ([#1173](https://github.com/TanStack/virtual/pull/1173))

  New `anchorTo: 'end'` mode keeps the current visible item stable when older items are prepended, while preserving the existing start-anchored behavior by default. It also keeps an end-pinned viewport pinned when the last item grows during streaming output.

  Add `followOnAppend` so new items scroll into view only when the viewport was already at the end, plus `scrollEndThreshold`, `scrollToEnd()`, `getDistanceFromEnd()`, and `isAtEnd()` helpers for chat-style integrations.

## 3.15.0

### Minor Changes

- iOS Safari momentum-scroll handling. Writing `scrollTop` while a finger ([#1168](https://github.com/TanStack/virtual/pull/1168))
  is on the screen, during momentum decay, or while the page is in the
  elastic-overscroll bounce zone all cancel the in-flight scroll in iOS
  WebKit. The virtualizer previously had no iOS-specific handling, which
  manifested as the recurring "scroll abruptly stops when content above
  resizes" complaints on Safari mobile.

  Adds three layers of protection, default-on, all transparent to
  consumers:
  - **Touch event distinction.** A touchstart→touchend window plus a
    150 ms grace timer for the early-momentum phase. Scroll-position
    adjustments triggered during any of these states accumulate into a
    `_iosDeferredAdjustment` field instead of writing `scrollTop`.
  - **Subpixel reconciliation.** When the browser reports back a rounded
    `scrollTop` within 1.5 px of a value we just wrote, the virtualizer
    prefers the intended value rather than treating the round-trip as a
    user scroll.
  - **Elastic-overscroll clamp.** The deferred-adjustment flush is skipped
    when `scrollTop` is outside `[0, scrollHeight - clientHeight]`,
    preventing a snap-back jolt at end-of-bounce. The next in-bounds
    scroll event retries.

  Non-iOS code paths are unchanged. iOS detection is SSR-safe and cached
  after first call. Bundle cost is ~370 B gzip in the consumer-minified
  production build — kept default-on because iOS Safari is a large share
  of mobile traffic for the apps that use virtualization heavily.

- Skip the scroll-position adjustment while the user is scrolling backward ([#1168](https://github.com/TanStack/virtual/pull/1168))
  by default. When an above-viewport item resizes during backward scroll
  (images load, content reflows, etc.) the prior behavior wrote `scrollTop`
  to keep the visible window stable — but on backward scroll that write
  fights the user's direction and produces visible "items jump up while I
  scroll up" jank. This was the largest single complaint cluster in the
  issue tracker (multiple recurring threads spanning years; users had
  independently rediscovered the same workaround at least five times).

  Forward-scroll and idle (mount-time) adjustments still fire as before
  to preserve visual stability of the visible window. Consumers who want
  the old behavior — adjusting on every above-viewport resize regardless
  of direction — can assign `shouldAdjustScrollPositionOnItemSizeChange`
  directly on the virtualizer instance. This instance property is checked
  before the default branch.

- Add `takeSnapshot()` instance method for scroll-restoration round-trips. ([#1168](https://github.com/TanStack/virtual/pull/1168))
  Returns the currently-measured items as plain `VirtualItem` objects;
  pair with the current `scrollOffset` to persist scroll position across
  remounts (route navigation, list-view modals, etc.). The result feeds
  back through the existing `initialMeasurementsCache` option:

  ```tsx
  const snapshot = virtualizer.takeSnapshot()
  const offset = virtualizer.scrollOffset
  // later, on remount:
  useVirtualizer({
    // …
    initialMeasurementsCache: snapshot,
    initialOffset: offset,
  })
  ```

  Closes the gap to virtua's `takeCacheSnapshot()` and react-virtuoso's
  `getState`. Only items actually rendered (and thus measured) are
  included; unmeasured items fall back to `estimateSize` on restore.

- Mount-time, measurement, and memory rewrite for huge lists. The hot path ([#1168](https://github.com/TanStack/virtual/pull/1168))
  through `getMeasurements()` no longer allocates a `VirtualItem` object per
  index for single-lane lists; instead it fills a `Float64Array` of
  start/size pairs and materializes `VirtualItem` objects lazily through a
  `Proxy`-backed view when consumers index into them. Internal hot paths
  (`calculateRange`, `getVirtualItemForOffset`, `getTotalSize`, `resizeItem`)
  read directly from the typed-array storage to avoid the Proxy.

  Also collapses a chain of smaller hotspots discovered in an audit pass:
  the per-resize `Map` clone in `resizeItem`, the `Object.entries+delete`
  deopt in `setOptions`, the `Math.min(...pendingMeasuredCacheIndexes)`
  spread, the `defaultRangeExtractor` `push` growth pattern, the eager
  `measurementsCache` reference invalidation, and the leaked `elementsCache`
  entries when a `ResizeObserver` fires for a node React already replaced.

  Headline impact (measured against actual `Virtualizer` instances with
  vitest bench):
  - Cold mount @ 100k items: ~2.5 ms → ~0.5 ms (4.7×)
  - Cold mount @ 500k items: ~14 ms → ~2.7 ms (5.2×)
  - `resizeItem` storm of 10,000 measurements + final `getMeasurements`:
    ~1.9 s → ~1.3 ms (≈1382×) — this was the dominant `Map`-clone bug
  - `setOptions` × 10,000 calls (React-render-storm proxy): ~14 ms → ~1.3 ms
    (11×)

  The lanes>1 path keeps the previous eager allocation (lane assignment is
  order-dependent and harder to defer cleanly); behavior is unchanged
  there.

  No public API change. `measurementsCache` is still an
  `Array<VirtualItem>`-shaped value supporting `[i]`, `.length`, iteration,
  etc. Internal consumers that previously read fields off `VirtualItem`
  objects continue to do so transparently.

### Patch Changes

- `scrollToIndex(N, { behavior: 'smooth' })` on a dynamic-height list no ([#1168](https://github.com/TanStack/virtual/pull/1168))
  longer snaps to `behavior: 'auto'` the moment a measurement shifts the
  computed target offset. While the scroll is still more than a viewport
  away from the new target, smooth scroll continues with the updated
  endpoint; only on the final approach do we fall back to 'auto' for
  precise landing. The user-visible effect is one continuous smooth
  motion that subtly adjusts its endpoint as measurements arrive,
  instead of the prior animation-then-snap pattern.

  Also: once `reconcileScroll` reaches its stable-frames threshold, it
  writes the exact target offset one final time. This is a no-op when
  `scrollTop` already equals the target (the common case) but corrects
  the rare subpixel-rounding case where smooth scroll undershoots by
  less than 1 px.

- Don't call `getItemKey` with a possibly-stale index when cleaning up ([#1168](https://github.com/TanStack/virtual/pull/1168))
  `elementsCache` for a disconnected node. The cleanup now finds the
  matching entry by node identity, so removing items from the end of
  the list while a `ResizeObserver` still has the now-detached node
  queued no longer throws (regression of #1148).

- Two correctness fixes in the new code: ([#1168](https://github.com/TanStack/virtual/pull/1168))
  - `measure()` now resets `pendingMin` so a prior `resizeItem()` that left
    it non-null can't preserve stale `measurementsCache` entries before that
    index. The next rebuild is guaranteed to start at 0.
  - The iOS deferred-adjustment flush now rolls its accumulated delta into
    `scrollAdjustments`. Without this, a resize landing between the flush
    and the resulting scroll event would compute the next correction from
    the stale pre-flush offset.

## 3.14.0

### Minor Changes

- feat(virtual-core): add laneAssignmentMode option ([#1115](https://github.com/TanStack/virtual/pull/1115))

## 3.13.23

### Patch Changes

- fix(virtual-core): remove incorrect elementsCache cleanup using getItemKey ([#1148](https://github.com/TanStack/virtual/pull/1148))

## 3.13.22

### Patch Changes

- Add 'instant' to ScrollBehavior type to match the W3C spec ([#1122](https://github.com/TanStack/virtual/pull/1122))

- perf(virtual-core): skip sync DOM reads during normal scrolling ([#1146](https://github.com/TanStack/virtual/pull/1146))

## 3.13.21

### Patch Changes

- fix(virtual-core): smooth scrolling for dynamic item sizes ([#1108](https://github.com/TanStack/virtual/pull/1108))

## 3.13.20

### Patch Changes

- fix(virtual-core): early return in \_measureElement for disconnected nodes ([#1135](https://github.com/TanStack/virtual/pull/1135))

## 3.13.19

### Patch Changes

- Fix crash when component unmounts during `scrollToIndex` by adding a null guard for `targetWindow` inside the `requestAnimationFrame` callback ([#1129](https://github.com/TanStack/virtual/pull/1129))

## 3.13.18

### Patch Changes

- revert(virtual-core): "notify framework when count changes" 2542c5a ([#1112](https://github.com/TanStack/virtual/pull/1112))

## 3.13.17

### Patch Changes

- fix(virtual-core): preserve auto alignment for visible items when scrolling ([#1110](https://github.com/TanStack/virtual/pull/1110))

## 3.13.16

### Patch Changes

- fix(virtual-core): improve scrollToIndex reliability in dynamic mode ([#1106](https://github.com/TanStack/virtual/pull/1106))
  - Wait extra frame for ResizeObserver measurements before verifying position
  - Abort pending scroll operations when new scrollToIndex is called

## 3.13.15

### Patch Changes

- fix(virtual-core): scroll to last index properly ([#1105](https://github.com/TanStack/virtual/pull/1105))

## 3.13.14

### Patch Changes

- Fix: Correct lane assignments when lane count changes dynamically ([#1095](https://github.com/TanStack/virtual/pull/1095))

  Fixed a critical bug where changing the number of lanes dynamically would cause layout breakage with incorrect lane assignments. When the lane count changed (e.g., from 3 to 2 columns in a responsive masonry layout), some virtual items would retain their old lane numbers, causing out-of-bounds errors and broken layouts.

  **Root Cause**: After clearing measurements cache on lane change, the virtualizer was incorrectly restoring data from `initialMeasurementsCache`, which contained stale lane assignments from the previous lane count.

  **Fix**: Skip `initialMeasurementsCache` restoration during lane transitions by checking the `lanesSettling` flag. This ensures all measurements are recalculated with correct lane assignments for the new lane count.

  **Before**:

  ```typescript
  // With lanes = 2
  virtualItems.forEach((item) => {
    columns[item.lane].push(item) // ❌ Error: item.lane could be 3
  })
  ```

  **After**:

  ```typescript
  // With lanes = 2
  virtualItems.forEach((item) => {
    columns[item.lane].push(item) // ✅ item.lane is always 0 or 1
  })
  ```

  This fix is essential for responsive masonry layouts where column count changes based on viewport width. No performance impact as it only affects the lane change transition path.

## 3.13.13

### Patch Changes

- Fix: Notify framework when count changes to update getTotalSize() ([#1085](https://github.com/TanStack/virtual/pull/1085))

  Fixed an issue where `getTotalSize()` would return stale values when the `count` option changed (e.g., during filtering or search operations). The virtualizer now automatically notifies the framework when measurement-affecting options change, ensuring the UI updates correctly without requiring manual `useMemo` workarounds.

  **Before**: When filtering items, the list container would maintain its previous height, causing excessive blank space (when count decreased) or inaccessible items (when count increased).

  **After**: Height updates automatically when count changes, providing the correct user experience.

  This fix applies to all framework adapters and has minimal performance impact (< 0.1ms per change).

- fix: stabilize lane assignments in masonry layout ([#1080](https://github.com/TanStack/virtual/pull/1080))

  Added lane assignment caching to prevent items from jumping between lanes when viewport is resized. Previously, items could shift to different lanes during resize due to recalculating "shortest lane" with slightly different heights.

  Changes:
  - Added `laneAssignments` cache (Map<index, lane>) to persist lane assignments
  - Lane cache is cleared when `lanes` option changes or `measure()` is called
  - Lane cache is cleaned up when `count` decreases (removes stale entries)
  - Lane cache is cleared when virtualizer is disabled

## 3.13.12

### Patch Changes

- fix(virtual-core): scroll to index doesn't scroll to bottom correctly ([#1029](https://github.com/TanStack/virtual/pull/1029))

## 3.13.11

### Patch Changes

- Revert "Adapt default logic to adjust scroll position only on backward scrolling (#1002)" ([#1026](https://github.com/TanStack/virtual/pull/1026))

## 3.13.10

### Patch Changes

- fix(virtual-core): Adapt default logic to adjust scroll position only on backward scrolling ([#1002](https://github.com/TanStack/virtual/pull/1002))

## 3.13.9

### Patch Changes

- fix(virtual-core): fix `Error: Unexpected undefined` ([#1004](https://github.com/TanStack/virtual/pull/1004))

## 3.13.8

### Patch Changes

- fix(virtual-core): loosen approxEqual to allow 1px difference ([#995](https://github.com/TanStack/virtual/pull/995))

## 3.13.7

### Patch Changes

- fix(virtual-core): prevent measurement jitter when scale is applied ([#986](https://github.com/TanStack/virtual/pull/986))

## 3.13.6

### Patch Changes

- fix(virtual-core): fix total size calculation for single item in multi-lane ([`042616f`](https://github.com/TanStack/virtual/commit/042616f39ced842470db0b4b40fca77f22454b7f))

## 3.13.5

### Patch Changes

- fix(core): handle case when item count is less than or equal to lanes ([#964](https://github.com/TanStack/virtual/pull/964))

## 3.13.4

### Patch Changes

- fix(virtual-core): update maybeNotify cache when deps change ([#957](https://github.com/TanStack/virtual/pull/957))

- fix(virtual-core): set `useScrollendEvent` default to false for bette… ([#951](https://github.com/TanStack/virtual/pull/951))

## 3.13.3

### Patch Changes

- fix(virtual-core): expand range in masonry layouts to catch items from all lanes ([#937](https://github.com/TanStack/virtual/pull/937))
