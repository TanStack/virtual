import React from 'react'
import { createRoot } from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

// Two lists side by side, keyed by name. Swapping them makes React move the
// DOM node of one, and the browser puts a moved scroll element back at 0
// without a scroll event.
function List({
  name,
  anchorTo,
}: {
  name: string
  anchorTo?: 'start' | 'end'
}) {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: 1000,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
    anchorTo,
  })

  return (
    <div
      ref={parentRef}
      data-testid={name}
      data-scrolling={virtualizer.isScrolling}
      style={{ height: 300, width: 200, overflow: 'auto' }}
    >
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            style={{
              position: 'absolute',
              top: 0,
              height: item.size,
              transform: `translateY(${item.start}px)`,
            }}
          >
            {name} {item.index}
          </div>
        ))}
      </div>
    </div>
  )
}

function App() {
  const [names, setNames] = React.useState(['a', 'b'])
  const anchorTo =
    new URLSearchParams(window.location.search).get('anchorTo') === 'end'
      ? 'end'
      : undefined
  return (
    <>
      <button
        data-testid="swap"
        onClick={() => setNames(([first, second]) => [second!, first!])}
      >
        Swap
      </button>
      <div style={{ display: 'flex' }}>
        {names.map((name) => (
          <List key={name} name={name} anchorTo={anchorTo} />
        ))}
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
