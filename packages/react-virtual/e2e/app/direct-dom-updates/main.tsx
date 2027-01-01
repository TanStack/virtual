import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

const ITEM_SIZE = 40
const COUNT = 1000

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)

  const params = new URLSearchParams(window.location.search)
  const mode = (params.get('mode') ?? 'transform') as 'position' | 'transform'
  // When set, the consumer omits `containerRef`. The virtualizer must then make
  // no direct DOM writes at all (neither item positions nor container size),
  // leaving the consumer to own them — while still skipping re-renders.
  const noContainer = params.get('noContainer') === '1'
  const rtl = params.get('rtl') === '1'
  const [count, setCount] = React.useState(rtl ? 3 : COUNT)

  const renderCount = React.useRef(0)
  renderCount.current += 1

  const rowVirtualizer = useVirtualizer({
    count,
    horizontal: rtl,
    isRtl: rtl,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ITEM_SIZE,
    overscan: 2,
    directDomUpdates: true,
    directDomUpdatesMode: mode,
  })

  return (
    <div>
      <div data-testid="render-count">{renderCount.current}</div>
      <div data-testid="mode">{mode}</div>
      <button
        id="scroll-to-500"
        onClick={() => rowVirtualizer.scrollToIndex(500)}
      >
        Scroll to 500
      </button>
      {rtl && <button onClick={() => setCount(COUNT)}>Grow list</button>}

      <div
        ref={parentRef}
        id="scroll-container"
        dir={rtl ? 'rtl' : undefined}
        style={{ height: 400, width: rtl ? 200 : undefined, overflow: 'auto' }}
      >
        <div
          ref={noContainer ? undefined : rowVirtualizer.containerRef}
          id="inner"
          style={{
            position: 'relative',
            ...(rtl ? { minWidth: '100%' } : { width: '100%' }),
          }}
        >
          {rowVirtualizer.getVirtualItems().map((v) => (
            <div
              key={v.key}
              data-testid={`item-${v.index}`}
              ref={rowVirtualizer.measureElement}
              data-index={v.index}
              style={{
                position: 'absolute',
                left: rtl ? undefined : 0,
                right: rtl && mode === 'transform' ? 0 : undefined,
                top: rtl || mode === 'transform' ? 0 : undefined,
                width: rtl ? ITEM_SIZE : '100%',
                height: ITEM_SIZE,
              }}
            >
              Row {v.index}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
