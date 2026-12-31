import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Root shell: hosts the routed workbench. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class App {}
