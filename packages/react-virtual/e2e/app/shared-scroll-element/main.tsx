import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Virtualizer } from '@tanstack/react-virtual'

// Two lists in one scroller, one virtualizer each, as in the repro of #1479.
// Rows are 80px and estimated at 40px, so rows measured above the visible
// area make both virtualizers correct the scroll position, often in the same
// frame. Each list's `scrollMargin` is the `offsetTop` of a marker right
// before it, and both lists use `scrollAdjustmentMode: 'relative'`, as the
// `scrollMargin` docs suggest.
const ROW = 80
const ESTIMATE = 40
const overflowAnchor =
  new URLSearchParams(window.location.search).get('anchor') === 'none'
    ? 'none'
    : 'auto'

const lists: Record<string, Virtualizer<HTMLDivElement, Element>> = {}
;(window as any).__lists = lists

const List = ({
  name,
  scrollElement,
}: {
  name: string
  scrollElement: HTMLDivElement
}) => {
  const markerRef = React.useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = React.useState(0)
  React.useLayoutEffect(() => {
    const update = () => setScrollMargin(markerRef.current!.offsetTop)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(scrollElement.firstElementChild!)
    return () => observer.disconnect()
  }, [scrollElement])

  const virtualizer = useVirtualizer({
    count: 30,
    getScrollElement: () => scrollElement,
    estimateSize: () => ESTIMATE,
    scrollMargin,
    scrollAdjustmentMode: 'relative',
    overscan: 3,
  })
  lists[name] = virtualizer

  return (
    <>
      <div ref={markerRef} />
      <div style={{ position: 'relative', height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              transform: `translateY(${item.start - scrollMargin}px)`,
            }}
          >
            <div data-row={`${name}-${item.index}`} style={{ height: ROW }}>
              {name} {item.index}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

const App = () => {
  const [scrollElement, setScrollElement] =
    React.useState<HTMLDivElement | null>(null)
  const [showB, setShowB] = React.useState(false)

  React.useEffect(() => {
    ;(window as any).__showB = () => setShowB(true)
    ;(window as any).__ready = true
  }, [])

  return (
    <div
      ref={setScrollElement}
      id="scroll-container"
      style={{
        height: 400,
        overflow: 'auto',
        position: 'relative',
        overflowAnchor,
      }}
    >
      <div>
        {scrollElement && <List name="a" scrollElement={scrollElement} />}
        {scrollElement && showB && (
          <List name="b" scrollElement={scrollElement} />
        )}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
