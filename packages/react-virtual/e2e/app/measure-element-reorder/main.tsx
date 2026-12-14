import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

interface Item {
  id: string
  height: number
}

const INITIAL_ITEMS: Array<Item> = [
  { id: 'item-a', height: 100 },
  { id: 'item-b', height: 40 },
  { id: 'item-c', height: 40 },
]

// ?mode=item-keys (default): getItemKey returns the item id, rows are keyed by index.
// ?mode=index-keys: default getItemKey (index), rows are keyed by item id.
const mode =
  new URLSearchParams(window.location.search).get('mode') ?? 'item-keys'

// ?ref=stable passes virtualizer.measureElement itself, which React does not
// call again on re-render. The default is an inline callback, which it does.
const stableRef =
  new URLSearchParams(window.location.search).get('ref') === 'stable'

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const [items, setItems] = React.useState(INITIAL_ITEMS)
  const [expandedId, setExpandedId] = React.useState<string | null>(null)

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 50,
    ...(mode === 'item-keys'
      ? { getItemKey: (index: number) => items[index].id }
      : {}),
  })

  const swapFirstTwo = () => {
    setItems((prev) => [prev[1], prev[0], ...prev.slice(2)])
  }

  return (
    <div>
      <button data-testid="swap" onClick={swapFirstTwo}>
        Swap first two
      </button>
      <div
        ref={parentRef}
        id="scroll-container"
        style={{ height: 400, overflow: 'auto' }}
      >
        <div
          style={{
            height: rowVirtualizer.getTotalSize(),
            position: 'relative',
          }}
        >
          {rowVirtualizer.getVirtualItems().map((v) => {
            const item = items[v.index]
            const isExpanded = expandedId === item.id

            return (
              <div
                key={mode === 'item-keys' ? v.index : item.id}
                data-testid={item.id}
                ref={
                  stableRef
                    ? rowVirtualizer.measureElement
                    : (node) => rowVirtualizer.measureElement(node)
                }
                data-index={v.index}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  transform: `translateY(${v.start}px)`,
                  width: '100%',
                }}
              >
                <div style={{ height: item.height, boxSizing: 'border-box' }}>
                  <span>Row {item.id}</span>
                  <button
                    data-testid={`expand-${item.id}`}
                    onClick={() =>
                      setExpandedId((prev) =>
                        prev === item.id ? null : item.id,
                      )
                    }
                  >
                    {isExpanded ? 'Collapse' : 'Expand'}
                  </button>
                </div>
                {isExpanded && (
                  <div
                    data-testid={`content-${item.id}`}
                    style={{ height: 120, background: '#eee' }}
                  >
                    Expanded content for {item.id}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div data-testid="total-size">{rowVirtualizer.getTotalSize()}</div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
