import { Service, signal } from '@angular/core';
import type { DisplayMode } from '../../data/types';

/** The right-hand panel's tabs. */
export type SideTab = 'inspect' | 'tools' | 'checks' | 'review';

/** Panel layout and display settings. */
@Service()
export class DisplayStore {
  /** How parts are drawn. */
  readonly mode = signal<DisplayMode>('shaded');
  /** Whether hidden parts stay as faint context instead of disappearing. */
  readonly context = signal(false);
  readonly partsOpen = signal(true);
  readonly inspectorOpen = signal(true);
  readonly statsOpen = signal(false);
  readonly helpOpen = signal(false);
  readonly tab = signal<SideTab>('inspect');
  /** Bumped by `/` so the search field takes focus. */
  readonly searchRequests = signal(0);
}
