import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  viewChild,
} from '@angular/core'
import type { ElementRef } from '@angular/core'
import { injectVirtualizer } from '@tanstack/angular-virtual'

@Component({
  standalone: true,
  selector: 'app-resize-callback-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="resize-first" (click)="resizeFirst()">Resize first row</button>
    <button id="clear-callback" (click)="clearCallback()">
      Clear callback
    </button>
    <div data-testid="calls">Calls: {{ calls() }}</div>
    <div data-testid="error">{{ error() }}</div>

    <div #scrollElement style="height: 300px; overflow: auto">
      <div
        style="position: relative; width: 100%"
        [style.height.px]="virtualizer.getTotalSize()"
      >
        @for (row of virtualizer.getVirtualItems(); track row.index) {
          <div
            [attr.data-index]="row.index"
            style="position: absolute; top: 0; left: 0; width: 100%; height: 50px"
            [style.transform]="'translateY(' + row.start + 'px)'"
          >
            Row {{ row.index }}
          </div>
        }
      </div>
    </div>
  `,
})
export class ResizeCallbackListComponent {
  count = input.required<number>()

  scrollElement = viewChild<ElementRef<HTMLDivElement>>('scrollElement')

  calls = signal(0)
  error = signal('')

  // Reads a required input, so the instance cannot be created before the
  // inputs are set.
  virtualizer = injectVirtualizer(() => ({
    scrollElement: this.scrollElement(),
    count: this.count(),
    estimateSize: () => 50,
  }))

  constructor() {
    try {
      // docs/api/virtualizer.md: assign it on the instance after creating it.
      this.virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => {
        this.calls.update((calls) => calls + 1)
        return false
      }
    } catch (error) {
      this.error.set(String(error))
    }
  }

  resizeFirst() {
    // A new size each time, so every click is a real resize.
    this.virtualizer.resizeItem(
      0,
      this.virtualizer.measurementsCache()[0].size + 10,
    )
  }

  clearCallback() {
    this.virtualizer.shouldAdjustScrollPositionOnItemSizeChange = undefined
  }
}
