export interface Prefs {
  readonly theme: 'system' | 'light' | 'dark';
  /** one finger draws; two fingers still scroll and zoom */
  readonly fingerDraw: boolean;
  readonly predict: boolean;
  readonly desynchronized: boolean;
}

export const defaultPrefs: Prefs = { theme: 'system', fingerDraw: false, predict: true, desynchronized: true };
