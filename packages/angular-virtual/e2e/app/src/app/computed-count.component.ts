import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core'
import { injectVirtualizer } from '@tanstack/angular-virtual'

@Component({
  standalone: true,
  selector: 'app-computed-count',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <button data-testid="set-0" type="button" (click)="setCount(0)">
        Set 0
      </button>
      <button data-testid="set-20" type="button" (click)="setCount(20)">
        Set 20
      </button>
      <button data-testid="set-35" type="button" (click)="setCount(35)">
        Set 35
      </button>
      <button data-testid="set-5" type="button" (click)="setCount(5)">
        Set 5
      </button>
      <button
        data-testid="toggle-tall"
        type="button"
        (click)="toggleFirstItemHeight()"
      >
        Toggle tall first item
      </button>
      <button
        data-testid="measure-burst"
        type="button"
        (click)="measureAllVisible()"
      >
        Measure burst
      </button>

      <div data-testid="item-count">{{ count() }}</div>
      <div data-testid="last-index">{{ lastVirtualIndex() }}</div>
      <div data-testid="effect-total">{{ effectTotalSize() }}</div>
      <div data-testid="total-size">{{ virtualizer.getTotalSize() }}</div>

      <div
        #scrollElement
        data-testid="scroll-container"
        style="height: 200px; overflow: auto;"
      >
        <div
          style="position: relative; width: 100%;"
          [style.height.px]="virtualizer.getTotalSize()"
        >
          @for (row of virtualizer.getVirtualItems(); track row.index) {
            <div
              #virtualItem
              [attr.data-testid]="'row-' + row.index"
              [attr.data-index]="row.index"
              style="position: absolute; top: 0; left: 0; width: 100%; box-sizing: border-box;"
              [style.height.px]="
                row.index === 0 && tallFirstItem()
                  ? 90
                  : (row.index === 1 || row.index === 2) && tallExtraRows()
                    ? 70
                    : 40
              "
              [style.transform]="'translateY(' + row.start + 'px)'"
            >
              Row {{ row.index }}
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class ComputedCountComponent {
  scrollElement = viewChild<ElementRef<HTMLDivElement>>('scrollElement')
  virtualItems = viewChildren<ElementRef<HTMLDivElement>>('virtualItem')

  count = signal(0)
  tallFirstItem = signal(false)
  tallExtraRows = signal(false)
  effectTotalSize = signal(0)

  virtualizer = injectVirtualizer(() => ({
    scrollElement: this.scrollElement(),
    count: this.count(),
    estimateSize: () => 40,
    overscan: 2,
  }))

  // Regression target for #1096: reading getVirtualItems() inside computed()
  lastVirtualIndex = computed(() => {
    const items = this.virtualizer.getVirtualItems()
    return items.at(-1)?.index ?? -1
  })

  // Regression target for #1096: reading getVirtualItems() & getTotalSize() inside effect()
  #syncEffect = effect(() => {
    this.virtualizer.getVirtualItems()
    this.effectTotalSize.set(this.virtualizer.getTotalSize())
  })

  setCount(nextCount: number) {
    this.count.set(nextCount)
  }

  toggleFirstItemHeight() {
    this.tallFirstItem.update((v) => !v)
    queueMicrotask(() => {
      const first = this.virtualItems()[0]?.nativeElement
      if (first) {
        this.virtualizer.measureElement(first)
      }
    })
  }

  measureAllVisible() {
    this.tallExtraRows.set(true)
    setTimeout(() => {
      this.virtualItems().forEach((el) => {
        this.virtualizer.measureElement(el.nativeElement)
      })
    }, 0)
  }
}
