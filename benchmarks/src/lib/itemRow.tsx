import type { Item } from './dataset'
import { HeavyRow } from './heavyRow'

export function ItemRow({
  item,
  itemSize,
  dynamic,
  index,
  heavy = false,
}: {
  item: Item
  itemSize: number
  dynamic: boolean
  index: number
  heavy?: boolean
}) {
  return (
    <div
      data-index={index}
      className={'item ' + (index % 2 === 0 ? 'even' : '')}
      style={{
        minHeight: dynamic ? undefined : itemSize,
        boxSizing: 'border-box',
      }}
    >
      {heavy ? <HeavyRow item={item} index={index} /> : item.text}
    </div>
  )
}
