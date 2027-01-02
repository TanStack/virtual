import { beforeEach, test, expect, vi } from 'vitest'
import * as React from 'react'
import { act, render, renderHook, screen } from '@testing-library/react'

import { useVirtualizer, useWindowVirtualizer, Range } from '../src/index'
import type { ReactVirtualizer } from '../src/index'

beforeEach(() => {
  Object.defineProperties(HTMLElement.prototype, {
    scrollHeight: {
      configurable: true,
      get: () => Number.MAX_SAFE_INTEGER,
    },
    scrollWidth: {
      configurable: true,
      get: () => Number.MAX_SAFE_INTEGER,
    },
  })
})

let renderer: vi.Mock<undefined, []>

interface ListProps {
  count?: number
  overscan?: number
  height?: number
  width?: number
  itemSize?: number
  rangeExtractor?: (range: Range) => number[]
  dynamic?: boolean
  gap?: number
  initialOffset?: number
}

function List({
  count = 200,
  overscan,
  height = 200,
  width = 200,
  itemSize,
  rangeExtractor,
  dynamic,
  gap,
  initialOffset,
}: ListProps) {
  renderer()

  const parentRef = React.useRef<HTMLDivElement>(null)

  const elementRectCallbackRef = React.useRef<
    ((rect: { height: number; width: number }) => void) | null
  >(null)

  const rowVirtualizer = useVirtualizer({
    count,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 50,
    overscan,
    observeElementRect: (_, cb) => {
      cb({ height, width })
      elementRectCallbackRef.current = cb
    },
    measureElement: () => itemSize ?? 0,
    rangeExtractor,
    gap,
    initialOffset,
  })

  React.useEffect(() => {
    elementRectCallbackRef.current?.({ height, width })
  }, [height, width])

  const measureElement = dynamic ? rowVirtualizer.measureElement : undefined

  const items = rowVirtualizer.getVirtualItems()

  return (
    <div
      ref={parentRef}
      style={{ height, width, overflow: 'auto' }}
      data-testid="scroller"
    >
      <div
        style={{
          height: rowVirtualizer.getTotalSize(),
          width: '100%',
          position: 'relative',
        }}
      >
        {items.map((virtualRow) => (
          <div
            data-testid={`item-${virtualRow.key}`}
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={measureElement}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              transform: `translateY(${virtualRow.start}px)`,
              height: itemSize,
            }}
          >
            Row {virtualRow.index}
          </div>
        ))}
      </div>
    </div>
  )
}

beforeEach(() => {
  renderer = vi.fn(() => undefined)
})

test('should render', () => {
  render(<List />)

  expect(screen.queryByText('Row 0')).toBeInTheDocument()
  expect(screen.queryByText('Row 4')).toBeInTheDocument()
  expect(screen.queryByText('Row 5')).not.toBeInTheDocument()

  expect(renderer).toHaveBeenCalledTimes(2)
})

test('should render with overscan', () => {
  render(<List overscan={0} />)

  expect(screen.queryByText('Row 0')).toBeInTheDocument()
  expect(screen.queryByText('Row 3')).toBeInTheDocument()
  expect(screen.queryByText('Row 4')).not.toBeInTheDocument()

  expect(renderer).toHaveBeenCalledTimes(2)
})

test('should render given dynamic size', async () => {
  render(<List itemSize={100} dynamic />)

  expect(screen.queryByText('Row 0')).toBeInTheDocument()
  expect(screen.queryByText('Row 1')).toBeInTheDocument()
  expect(screen.queryByText('Row 2')).toBeInTheDocument()
  expect(screen.queryByText('Row 3')).not.toBeInTheDocument()

  expect(renderer).toHaveBeenCalledTimes(3)
})

test('should use rangeExtractor', () => {
  render(<List rangeExtractor={() => [0, 1]} />)

  expect(screen.queryByText('Row 0')).toBeInTheDocument()
  expect(screen.queryByText('Row 1')).toBeInTheDocument()
  expect(screen.queryByText('Row 2')).not.toBeInTheDocument()
})

test('should handle count change', () => {
  const { rerender } = render(<List count={2} />)

  expect(screen.queryByText('Row 0')).toBeInTheDocument()
  expect(screen.queryByText('Row 1')).toBeInTheDocument()
  expect(screen.queryByText('Row 2')).not.toBeInTheDocument()

  rerender(<List count={10} />)

  expect(screen.queryByText('Row 2')).toBeInTheDocument()
  expect(screen.queryByText('Row 4')).toBeInTheDocument()
  expect(screen.queryByText('Row 5')).not.toBeInTheDocument()
})

test('should handle gap change', () => {
  const { rerender } = render(<List count={10} gap={0} />)

  expect(screen.getByTestId('item-1')).toHaveStyle({
    transform: 'translateY(50px)',
  })

  rerender(<List count={10} gap={40} />)

  expect(screen.getByTestId('item-1')).toHaveStyle({
    transform: 'translateY(90px)',
  })
  expect(screen.getByTestId('item-2')).toHaveStyle({
    transform: 'translateY(180px)',
  })
})

test('should handle handle height change', () => {
  const { rerender } = render(<List count={0} height={0} />)

  expect(screen.queryByText('Row 0')).not.toBeInTheDocument()
  rerender(<List count={1} height={200} />)
  expect(screen.queryByText('Row 0')).toBeInTheDocument()
})

test('should not flushSync while measuring an item from its ref callback', () => {
  // `measureElement` is passed as a ref, so React calls it while committing. When
  // the measured size differs from the estimate for an item above the current
  // scroll offset, the virtualizer compensates the scroll position and notifies
  // synchronously. Calling flushSync from there makes React warn — it cannot flush
  // while it is already committing.
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

  render(<List itemSize={100} dynamic initialOffset={400} />)

  expect(
    errorSpy.mock.calls.filter((args) => String(args[0]).includes('flushSync')),
  ).toEqual([])

  errorSpy.mockRestore()
})

test('getOffsetForIndex in a layout effect sees the rows measured in the same commit', () => {
  const offsets: Array<number | undefined> = []

  function ScrollOnMount() {
    const parentRef = React.useRef<HTMLDivElement>(null)
    const virtualizer = useVirtualizer({
      count: 100,
      getScrollElement: () => parentRef.current,
      estimateSize: () => 50,
      observeElementRect: (_, cb) => cb({ height: 200, width: 200 }),
      measureElement: () => 100,
    })
    const items = virtualizer.getVirtualItems()

    // The rows' ref callbacks have measured them by the time this runs: React
    // attaches a component's child refs before running its layout effects.
    React.useLayoutEffect(() => {
      if (items.length > 0 && offsets.length === 0) {
        offsets.push(virtualizer.getOffsetForIndex(3, 'start')?.[0])
      }
    })

    return (
      <div ref={parentRef} style={{ height: 200, overflow: 'auto' }}>
        <div
          style={{ height: virtualizer.getTotalSize(), position: 'relative' }}
        >
          {items.map((item) => (
            <div
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
            />
          ))}
        </div>
      </div>
    )
  }

  render(<ScrollOnMount />)

  // Rows 0-2 measured at 100px each, not their 50px estimates.
  expect(offsets).toEqual([300])
})

// `directDomUpdates` rows rendered by a child component that re-renders on its
// own — local state, context, a resolved Suspense boundary — commit without the
// owner, so the owner's layout effect never positions them. With fixed-size
// rows, measuring them does not notify either.
function DirectList({
  children,
}: {
  children: (
    virtualizer: ReactVirtualizer<HTMLDivElement, HTMLDivElement>,
  ) => React.ReactNode
}) {
  const parentRef = React.useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: 10,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 50,
    observeElementRect: (_, cb) => cb({ height: 200, width: 200 }),
    measureElement: () => 50,
    directDomUpdates: true,
  })

  return (
    <div ref={parentRef} style={{ height: 200, overflow: 'auto' }}>
      {children(virtualizer)}
    </div>
  )
}

const DirectRows = React.memo(function DirectRows({
  virtualizer,
  show,
}: {
  virtualizer: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
  show: (setVisible: (visible: boolean) => void) => void
}) {
  const [visible, setVisible] = React.useState(false)
  show(setVisible)

  return (
    <div ref={virtualizer.containerRef} style={{ position: 'relative' }}>
      {virtualizer
        .getVirtualItems()
        .filter((item) => visible || item.index !== 2)
        .map((item) => (
          <div
            key={item.key}
            data-testid={`item-${item.key}`}
            data-index={item.index}
            ref={virtualizer.measureElement}
            style={{ position: 'absolute', top: 0, height: 50 }}
          />
        ))}
    </div>
  )
})

test.each(['transform', 'position'] as const)(
  'directDomUpdates handles RTL list growth and direction changes in %s mode',
  (mode) => {
    function List({ count, rtl = true }: { count: number; rtl?: boolean }) {
      const ref = React.useRef<HTMLDivElement>(null)
      const virtualizer = useVirtualizer({
        count,
        horizontal: true,
        isRtl: rtl,
        directDomUpdates: true,
        directDomUpdatesMode: mode,
        scrollMargin: 10,
        getScrollElement: () => ref.current,
        observeElementRect: (_, cb) => cb({ width: 200, height: 50 }),
        estimateSize: () => 50,
        measureElement: () => 50,
      })

      return (
        <div dir={rtl ? 'rtl' : 'ltr'} ref={ref}>
          <div
            ref={virtualizer.containerRef}
            style={{ position: 'relative', minWidth: '100%' }}
          >
            {virtualizer.getVirtualItems().map((item) => (
              <div
                key={item.key}
                data-index={item.index}
                data-testid={`item-${item.index}`}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  ...(mode === 'transform' && { [rtl ? 'right' : 'left']: 0 }),
                }}
              />
            ))}
          </div>
        </div>
      )
    }

    const position =
      mode === 'position'
        ? { right: '50px' }
        : { transform: 'translate3d(-50px, 0, 0)' }
    const { rerender } = render(<List count={3} />)
    expect(screen.getByTestId('item-1')).toHaveStyle(position)
    rerender(<List count={10} />)
    const item = screen.getByTestId('item-1')
    expect(item).toHaveStyle(position)

    rerender(<List count={10} rtl={false} />)
    expect(screen.getByTestId('item-1')).toBe(item)
    expect(item.style.right).toBe('')
    expect(item).toHaveStyle(
      mode === 'position'
        ? { left: '50px' }
        : { transform: 'translate3d(50px, 0, 0)' },
    )
    rerender(<List count={10} />)
    expect(screen.getByTestId('item-1')).toBe(item)
    expect(item.style.left).toBe('')
    expect(item).toHaveStyle(position)
  },
)

test('directDomUpdates positions a row a child mounts without the owner', () => {
  let setVisible: (visible: boolean) => void = () => {}

  render(
    <DirectList>
      {(virtualizer) => (
        <DirectRows
          virtualizer={virtualizer}
          show={(set) => (setVisible = set)}
        />
      )}
    </DirectList>,
  )

  expect(screen.getByTestId('item-1')).toHaveStyle({
    transform: 'translate3d(0, 50px, 0)',
  })
  expect(screen.queryByTestId('item-2')).not.toBeInTheDocument()

  act(() => setVisible(true))

  expect(screen.getByTestId('item-2')).toHaveStyle({
    transform: 'translate3d(0, 100px, 0)',
  })
})

test('directDomUpdates positions a late row with the same held correction as its neighbors', () => {
  let setVisible: (visible: boolean) => void = () => {}
  let list!: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
  render(
    <DirectList>
      {(virtualizer) => {
        list = virtualizer
        return (
          <DirectRows
            virtualizer={virtualizer}
            show={(set) => (setVisible = set)}
          />
        )
      }}
    </DirectList>,
  )

  // While overscrolled, a correction shifts the rendered rows together.
  act(() => {
    list.scrollElement!.scrollTop = -1
    list.scrollElement!.dispatchEvent(new Event('scroll'))
    list.shouldAdjustScrollPositionOnItemSizeChange = () => true
    list.resizeItem(0, 80)
  })
  act(() => setVisible(true))

  expect(screen.getByTestId('item-2')).toHaveStyle({
    transform: 'translate3d(0, 100px, 0)',
  })
})

test('directDomUpdates positions a late row outside the range of a capped list with the rows drawn', () => {
  let show: () => void = () => {}
  let list!: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
  const Rows = () => {
    const [isLate, setLate] = React.useState(false)
    show = () => setLate(true)
    const indexes = list.getVirtualItems().map((item) => item.index)
    return [...indexes, ...(isLate ? [9000] : [])].map((index) => (
      <div
        key={index}
        data-testid={`item-${index}`}
        data-index={index}
        ref={list.measureElement}
      />
    ))
  }
  function List() {
    const parentRef = React.useRef<HTMLDivElement>(null)
    list = useVirtualizer({
      count: 10_000,
      maxScrollSize: 100_000,
      getScrollElement: () => parentRef.current,
      estimateSize: () => 50,
      observeElementRect: (_, cb) => cb({ height: 500, width: 200 }),
      measureElement: () => 50,
      directDomUpdates: true,
    })
    return (
      <div ref={parentRef}>
        <div ref={list.containerRef}>
          <Rows />
        </div>
      </div>
    )
  }
  render(<List />)
  const element = list.scrollElement!
  Object.defineProperties(element, {
    scrollHeight: { value: 100_000 },
    clientHeight: { value: 500 },
  })
  act(() => {
    element.scrollTop = 50_000
    element.dispatchEvent(new Event('scroll'))
  })
  act(() => show())

  const start = (index: number) =>
    Number(
      /, (.+)px,/.exec(screen.getByTestId(`item-${index}`).style.transform)![1],
    )
  const drawn = list.getVirtualItems()[0]!
  expect(start(drawn.index)).toBe(drawn.start)
  expect(drawn.start).toBeLessThan(drawn.index * 50)
  expect(start(9000)).toBe(drawn.start + (9000 - drawn.index) * 50)
})

// At the end of the list, a row of the shorter lane grows above the viewport.
// The list gets no longer, so the browser clamps the correction. With
// `directDomUpdates` and the same rows in range, nothing renders after it.
test.each([false, true])(
  'a correction clamped at the end is not written on a later append, directDomUpdates: %s',
  (directDomUpdates) => {
    let list!: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
    let report!: (isScrolling: boolean) => void
    let sizer: HTMLDivElement | null = null
    let scrollTop = 0
    let renders = 0
    const contentHeight = () => parseFloat(sizer!.style.height)

    function List({ count }: { count: number }) {
      renders++
      const ref = React.useRef<HTMLDivElement | null>(null)
      list = useVirtualizer<HTMLDivElement, HTMLDivElement>({
        count,
        lanes: 2,
        directDomUpdates,
        estimateSize: () => 50,
        getScrollElement: () => ref.current,
        observeElementRect: (_, cb) => cb({ width: 200, height: 200 }),
        observeElementOffset: (_, cb) => {
          report = (isScrolling) => cb(scrollTop, isScrolling)
          report(false)
        },
        scrollToFn: (offset, { adjustments = 0 }) => {
          scrollTop = Math.min(offset + adjustments, contentHeight() - 200)
        },
      })
      return (
        <div
          ref={(node) => {
            ref.current = node
            if (!node) return
            Object.defineProperties(node, {
              scrollHeight: { configurable: true, get: contentHeight },
              clientHeight: { configurable: true, get: () => 200 },
            })
          }}
        >
          <div
            ref={(node) => {
              sizer = node
              list.containerRef(node)
            }}
            style={
              directDomUpdates ? undefined : { height: list.getTotalSize() }
            }
          />
        </div>
      )
    }

    const { rerender } = render(<List count={100} />)
    // Lane 1 ends at 2600, lane 0 at 2500.
    act(() => list.resizeItem(1, 150))
    scrollTop = 2400
    act(() => report(true))
    act(() => report(false))

    const before = renders
    act(() => list.resizeItem(10, 90))
    if (directDomUpdates) expect(renders).toBe(before)
    expect(list.getTotalSize()).toBe(2600)
    expect(list.scrollOffset).toBe(2400)

    rerender(<List count={102} />)
    expect(scrollTop).toBe(2400)
  },
)

test('directDomUpdates leaves a follow on append to the render that suspended', async () => {
  let list!: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
  let setCount!: (count: number) => void
  let resume!: () => void
  const loading = new Promise<void>((resolve) => (resume = resolve))
  let loaded = false
  let sizer: HTMLDivElement | null = null
  const writes: Array<number> = []

  function Row({ suspend }: { suspend: boolean }) {
    if (suspend && !loaded) throw loading
    return null
  }

  function List() {
    const ref = React.useRef<HTMLDivElement | null>(null)
    const [count, set] = React.useState(100)
    setCount = set
    list = useVirtualizer<HTMLDivElement, HTMLDivElement>({
      count,
      directDomUpdates: true,
      anchorTo: 'end',
      followOnAppend: true,
      initialOffset: 4800,
      estimateSize: () => 50,
      getScrollElement: () => ref.current,
      observeElementRect: (_, cb) => cb({ width: 200, height: 200 }),
      observeElementOffset: (_, cb) => cb(4800, false),
      scrollToFn: (offset, { adjustments = 0 }) => {
        writes.push(offset + adjustments)
      },
    })
    return (
      <div
        ref={(node) => {
          ref.current = node
          if (!node) return
          Object.defineProperties(node, {
            scrollHeight: {
              configurable: true,
              get: () => parseFloat(sizer!.style.height),
            },
            clientHeight: { configurable: true, get: () => 200 },
          })
        }}
      >
        <div
          ref={(node) => {
            sizer = node
            list.containerRef(node)
          }}
        />
        <Row suspend={count > 100} />
      </div>
    )
  }

  render(
    <React.Suspense>
      <List />
    </React.Suspense>,
  )
  await act(async () => React.startTransition(() => setCount(103)))
  writes.length = 0

  // A row above the viewport grows while the appended rows wait to commit.
  act(() => list.resizeItem(0, 51))
  const end = list.getTotalSize() - 200
  expect(writes).not.toContain(end)

  await act(async () => {
    loaded = true
    resume()
    await loading
  })
  expect(writes).toContain(end)
})

const DirectContainer = React.memo(function DirectContainer({
  virtualizer,
  show,
}: {
  virtualizer: ReactVirtualizer<HTMLDivElement, HTMLDivElement>
  show: (setVisible: (visible: boolean) => void) => void
}) {
  const [visible, setVisible] = React.useState(false)
  show(setVisible)

  if (!visible) return null

  return (
    <div ref={virtualizer.containerRef} style={{ position: 'relative' }}>
      {virtualizer.getVirtualItems().map((item) => (
        <div
          key={item.key}
          data-testid={`item-${item.key}`}
          data-index={item.index}
          ref={virtualizer.measureElement}
          style={{ position: 'absolute', top: 0, height: 50 }}
        />
      ))}
    </div>
  )
})

test('directDomUpdates positions rows a child mounts together with the container', () => {
  let setVisible: (visible: boolean) => void = () => {}

  render(
    <DirectList>
      {(virtualizer) => (
        <DirectContainer
          virtualizer={virtualizer}
          show={(set) => (setVisible = set)}
        />
      )}
    </DirectList>,
  )

  // React attaches the rows' refs before the container's, so they register
  // before there is a container to position them in.
  act(() => setVisible(true))

  expect(screen.getByTestId('item-3')).toHaveStyle({
    transform: 'translate3d(0, 150px, 0)',
  })
})

test('directDomUpdates renders the rows again after enabled is toggled off and on', () => {
  function ToggledList({ enabled }: { enabled: boolean }) {
    const parentRef = React.useRef<HTMLDivElement>(null)
    const virtualizer = useVirtualizer({
      count: 10,
      enabled,
      getScrollElement: () => parentRef.current,
      estimateSize: () => 50,
      observeElementRect: (_, cb) => cb({ height: 200, width: 200 }),
      directDomUpdates: true,
    })

    return (
      <div ref={parentRef} style={{ height: 200, overflow: 'auto' }}>
        <div ref={virtualizer.containerRef}>
          {virtualizer.getVirtualItems().map((item) => (
            <div key={item.key}>Row {item.index}</div>
          ))}
        </div>
      </div>
    )
  }

  const { rerender } = render(<ToggledList enabled />)
  expect(screen.queryByText('Row 3')).toBeInTheDocument()

  rerender(<ToggledList enabled={false} />)
  expect(screen.queryByText('Row 0')).not.toBeInTheDocument()

  rerender(<ToggledList enabled />)
  expect(screen.queryByText('Row 3')).toBeInTheDocument()
})

test('useWindowVirtualizer seeds a horizontal list from window.scrollX', () => {
  Object.defineProperties(window, {
    scrollX: { configurable: true, value: 300 },
    scrollY: { configurable: true, value: 1000 },
  })
  try {
    const { result } = renderHook(() =>
      useWindowVirtualizer({
        count: 100,
        estimateSize: () => 50,
        horizontal: true,
      }),
    )

    expect(result.current.getVirtualItems()[0]?.index).toBe(5)
    expect(result.current.scrollOffset).toBe(300)
  } finally {
    Object.defineProperties(window, {
      scrollX: { configurable: true, value: 0 },
      scrollY: { configurable: true, value: 0 },
    })
  }
})

test('useWindowVirtualizer keeps a scroll reset made between StrictMode mounts', () => {
  // Next.js scrolls the window to the top once after a navigation commits,
  // in a layout effect of a parent. StrictMode then runs the list's effects
  // again, and the reattach must not write the old scrollY back (#646).
  let scrollY = 3000
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    get: () => scrollY,
  })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((
    options: ScrollToOptions,
  ) => {
    scrollY = options.top ?? scrollY
  }) as typeof window.scrollTo)

  function List() {
    const virtualizer = useWindowVirtualizer({
      count: 1000,
      estimateSize: () => 50,
    })
    return <div style={{ height: virtualizer.getTotalSize() }} />
  }

  function Page() {
    const reset = React.useRef(false)
    React.useLayoutEffect(() => {
      if (reset.current) return
      reset.current = true
      window.scrollTo({ top: 0 })
    }, [])
    return <List />
  }

  try {
    render(
      <React.StrictMode>
        <Page />
      </React.StrictMode>,
    )

    expect(scrollY).toBe(0)
  } finally {
    scrollTo.mockRestore()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
  }
})
