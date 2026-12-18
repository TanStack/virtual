import React from 'react'
import ReactDOM from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useVirtualizer } from '@tanstack/react-virtual'

const items = Array.from({ length: 20 }, (_, i) => ({
  id: `item-${i}`,
  label: `Item ${i}`,
  height: 30 + (i % 3) * 20, // variable heights: 30, 50, 70
}))

const params = new URLSearchParams(location.search)

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = React.useState(false)
  const [expanded, setExpanded] = React.useState(false)

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => items[i].height - 10,
    getItemKey: (i) => items[i].id,
    useCachedMeasurements: hidden && !params.has('plain'),
    directDomUpdates: true,
    overscan: items.length,
    useAnimationFrameWithResizeObserver: params.has('raf'),
  })

  return (
    <div>
      <button data-testid="toggle" onClick={() => setHidden((h) => !h)}>
        {hidden ? 'Show' : 'Hide'}
      </button>
      <button
        onClick={() =>
          rowVirtualizer.scrollToIndex(items.length - 1, { align: 'end' })
        }
      >
        Scroll to end
      </button>
      <button
        onClick={() => {
          flushSync(() => setExpanded(true))
          rowVirtualizer.scrollToIndex(items.length - 1, { align: 'end' })
        }}
      >
        Grow and pin
      </button>
      <div data-testid="scrolling">
        {rowVirtualizer.isScrolling ? 'scrolling' : 'idle'}
      </div>
      <div
        data-testid="list-wrapper"
        style={{ display: hidden ? 'none' : 'block' }}
      >
        <div
          ref={parentRef}
          id="scroll-container"
          style={{ height: 200, overflow: 'auto' }}
        >
          <div
            ref={rowVirtualizer.containerRef}
            style={{ position: 'relative', width: '100%' }}
          >
            {rowVirtualizer.getVirtualItems().map((v) => {
              const item = items[v.index]
              return (
                <div
                  key={item.id}
                  data-testid={item.id}
                  ref={rowVirtualizer.measureElement}
                  data-index={v.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: item.height + (expanded && v.index === 18 ? 30 : 0),
                  }}
                >
                  {item.label}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div data-testid="total-size">{rowVirtualizer.getTotalSize()}</div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
