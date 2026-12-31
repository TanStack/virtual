import { ChangeDetectionStrategy, Component } from '@angular/core'
import { ResizeCallbackListComponent } from './resize-callback-list.component'

@Component({
  standalone: true,
  selector: 'app-resize-callback',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ResizeCallbackListComponent],
  template: `<app-resize-callback-list [count]="20" />`,
})
export class ResizeCallbackComponent {}
