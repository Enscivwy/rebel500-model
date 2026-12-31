import type { Routes } from '@angular/router';
import { provideNgtRenderer } from 'angular-three/dom';
import { WorkbenchPage } from './workbench-page';

/**
 * The workbench's lazily loaded routes. The angular-three renderer (and with it
 * three.js) is provided here, so it stays out of the initial bundle.
 */
export const WORKBENCH_ROUTES: Routes = [{ path: '', component: WorkbenchPage, providers: [provideNgtRenderer()] }];
