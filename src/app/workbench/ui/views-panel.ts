import { Component, inject } from '@angular/core';
import { PRESET_VIEWS, WorkbenchCommands } from '../state/workbench-commands';

/** Camera presets: the whole bike from each side, framed. */
@Component({
  selector: 'wb-views-panel',
  template: `
    <section class="panel-block" aria-labelledby="views-title">
      <h3 id="views-title">Camera</h3>
      <div class="flex flex-wrap gap-1">
        @for (v of views; track v.id) {
          <button type="button" class="tool is-boxed" (click)="commands.frameBike(v.direction)">{{ v.label }}</button>
        }
      </div>
    </section>
  `,
})
export class ViewsPanel {
  protected readonly commands = inject(WorkbenchCommands);
  protected readonly views = PRESET_VIEWS;
}
