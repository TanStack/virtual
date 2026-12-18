import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

// One list with its rows in flow inside a translated wrapper, and the
// browser's default `overflow-anchor`: scroll anchoring and the virtualizer
// both react to a row that grows above the viewport.
function App() {
  const ref = React.useRef<HTMLDivElement>(null)
  const [sizes, setSizes] = React.useState(() => Array(200).fill(50))
  const virtualizer = useVirtualizer({
    count: 200,
    getScrollElement: () => ref.current,
    estimateSize: () => 50,
    overscan: 10,
  })
  ;(window as any).__grow = (index: number) =>
    setSizes((prev) => prev.map((size, i) => (i === index ? size + 50 : size)))
  const items = virtualizer.getVirtualItems()

  return (
    <div
      ref={ref}
      id="scroll-container"
      style={{ height: 400, overflow: 'auto' }}
    >
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            transform: `translateY(${items[0]?.start ?? 0}px)`,
          }}
        >
          {items.map((item) => (
            <div
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              style={{ height: sizes[item.index] }}
            >
              Row {item.index}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
