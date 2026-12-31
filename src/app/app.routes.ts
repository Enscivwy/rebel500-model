import type { Routes } from '@angular/router';

/** The workbench is one lazily loaded view; its state lives in query parameters. */
export const routes: Routes = [
  {
    path: '',
    title: 'Rebel 500 workbench',
    loadChildren: () => import('./workbench/workbench.routes').then((module) => module.WORKBENCH_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
