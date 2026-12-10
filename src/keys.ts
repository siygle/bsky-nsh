// Keyboard-first navigation for the desktops (Omarchy apps are driven from the keyboard).
// Lists register themselves; the keys act on the one that is showing.
import { signal } from "nsh";

export interface KeyTarget {
  /** Whether this list is the one on screen (its tab, its top page, its sub-tab). */
  active: () => boolean;
  move: (delta: number) => void;
  open: () => void;
  /** The post under the cursor, for l / r / t / q. */
  post?: () => import("./types").PostView | undefined;
  refresh: () => void;
}

const targets = new Set<KeyTarget>();
export function registerTarget(t: KeyTarget) {
  targets.add(t);
  return () => targets.delete(t);
}
export function activeTarget(): KeyTarget | undefined {
  for (const t of targets) if (t.active()) return t;
  return undefined;
}

/** The help sheet (`?`). */
export const helpOpen = signal(false);

export const SHORTCUTS: [string, string][] = [
  ["j / k", "Next / previous post"],
  ["Enter", "Open post"],
  ["l", "Like"],
  ["r", "Reply"],
  ["t", "Repost"],
  ["q", "Quote"],
  ["n", "New post"],
  ["/", "Search"],
  ["1 – 4", "Switch tab"],
  ["[ / ]", "Previous / next feed"],
  [".", "Refresh"],
  ["Esc", "Back"],
  ["?", "These shortcuts"],
];
