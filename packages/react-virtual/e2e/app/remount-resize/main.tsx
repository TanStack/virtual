import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

// Rows are COLLAPSED tall and EXPANDED tall once expanded. The estimate equals
// the collapsed height, so the only size changes come from expanding a row.
const COLLAPSED = 60
const EXPANDED = 200

declare global {
  interface Window {
    expandRows: (indexes: Array<number>) => void
  }
}

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = React.useState<ReadonlySet<number>>(
    () => new Set(),
  )
  window.expandRows = (indexes) =>
    setExpanded((prev) => new Set([...prev, ...indexes]))

  const rowVirtualizer = useVirtualizer({
    count: 1000,
    getScrollElement: () => parentRef.current,
    estimateSize: () => COLLAPSED,
  })

  return (
    <div
      ref={parentRef}
      id="scroll-container"
      data-expanded={expanded.size}
      style={{ height: 400, overflow: 'auto' }}
    >
      <div
        style={{
          height: rowVirtualizer.getTotalSize(),
          position: 'relative',
        }}
      >
        {rowVirtualizer.getVirtualItems().map((v) => (
          <div
            key={v.key}
            ref={rowVirtualizer.measureElement}
            data-index={v.index}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              transform: `translateY(${v.start}px)`,
              width: '100%',
            }}
          >
            <div
              style={{ height: expanded.has(v.index) ? EXPANDED : COLLAPSED }}
            >
              Row {v.index}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
