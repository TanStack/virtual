import React from 'react'
import ReactDOM from 'react-dom/client'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import type { Virtualizer } from '@tanstack/react-virtual'

// The `shared-scroll-element` page with the window as the scroller: two
// lists, one window virtualizer each, rows 80px and estimated at 40px. Each
// list's `scrollMargin` is the document top of a marker right before it.
// `overflow-anchor: none` on `html`, as the `scrollMargin` docs ask for a
// shared scroller.
const ROW = 80
const ESTIMATE = 40

document.documentElement.style.overflowAnchor = 'none'
document.body.style.margin = '0'

const lists: Record<string, Virtualizer<Window, Element>> = {}
;(window as any).__lists = lists

const List = ({ name }: { name: string }) => {
  const markerRef = React.useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = React.useState(0)
  React.useLayoutEffect(() => {
    const update = () =>
      setScrollMargin(
        markerRef.current!.getBoundingClientRect().top + window.scrollY,
      )
    update()
    const observer = new ResizeObserver(update)
    observer.observe(document.getElementById('content')!)
    return () => observer.disconnect()
  }, [])

  const virtualizer = useWindowVirtualizer({
    count: 30,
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
  const [showB, setShowB] = React.useState(false)

  React.useEffect(() => {
    ;(window as any).__showB = () => setShowB(true)
    ;(window as any).__ready = true
  }, [])

  return (
    <div id="content">
      <List name="a" />
      {showB && <List name="b" />}
      {/* Room below the lists, so B 15 can reach the top of the window. */}
      <div style={{ height: 1000 }} />
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
