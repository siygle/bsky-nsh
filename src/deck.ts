// The deck's columns: what each shows, their order and widths, kept across launches.
import { signal, Storage } from "nsh";
import * as api from "./api";
import type { IconName } from "./ui";

export type ColumnKind = "timeline" | "feed" | "list" | "notifications" | "search" | "profile";
export type WidthKey = "S" | "M" | "L";
export const WIDTHS: Record<WidthKey, number> = { S: 320, M: 380, L: 480 };
export const WIDTH_KEYS: WidthKey[] = ["S", "M", "L"];
export const MAX_COLUMNS = 8;
export const GUTTER = 8;

export interface Column {
  id: string;
  kind: ColumnKind;
  title: string;
  /** A feed generator's or a list's at-uri. */
  uri?: string;
  /** A profile column's account (DID). */
  actor?: string;
  width: WidthKey;
}

export const KIND_ICONS: Record<ColumnKind, IconName> = {
  timeline: "home",
  feed: "hash",
  list: "list",
  notifications: "bell",
  search: "search",
  profile: "person",
};

/** What a column needs a signed-in account for. */
export const needsSession = (c: Column) => c.kind === "timeline" || c.kind === "notifications";

const COLUMNS_KEY = "bsky.deck.columns";

let seq = 0;
const newId = () => `c${Date.now().toString(36)}${(++seq).toString(36)}`;

export function defaultColumns(): Column[] {
  return [
    { id: newId(), kind: "timeline", title: "Following", width: "M" },
    { id: newId(), kind: "notifications", title: "Notifications", width: "M" },
    { id: newId(), kind: "feed", title: "Discover", uri: api.DISCOVER_FEED, width: "M" },
  ];
}

export const columns = signal<Column[]>(defaultColumns());

export async function loadColumns() {
  try {
    const saved = JSON.parse((await Storage.getItem(COLUMNS_KEY)) ?? "null");
    if (Array.isArray(saved) && saved.length) columns.set(saved);
  } catch {
    // corrupt: keep the defaults
  }
}

function save(next: Column[]) {
  columns.set(next);
  Storage.setItem(COLUMNS_KEY, JSON.stringify(next)).catch(() => {});
}

export function addColumn(c: Omit<Column, "id" | "width">) {
  if (columns().length >= MAX_COLUMNS) return false;
  save([...columns(), { ...c, id: newId(), width: "M" }]);
  return true;
}

export function removeColumn(id: string) {
  if (columns().length > 1) save(columns().filter((c) => c.id !== id));
}

export function moveColumn(id: string, delta: number) {
  const cols = [...columns()];
  const i = cols.findIndex((c) => c.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= cols.length) return;
  [cols[i], cols[j]] = [cols[j], cols[i]];
  save(cols);
}

export function setWidth(id: string, width: WidthKey) {
  save(columns().map((c) => (c.id === id ? { ...c, width } : c)));
}

export function cycleWidth(id: string) {
  const c = columns().find((x) => x.id === id);
  if (c) setWidth(id, WIDTH_KEYS[(WIDTH_KEYS.indexOf(c.width) + 1) % WIDTH_KEYS.length]);
}

/** Where a column starts in the deck's scroll. */
export function offsetOf(id: string) {
  let x = 0;
  for (const c of columns()) {
    if (c.id === id) return x;
    x += WIDTHS[c.width] + GUTTER;
  }
  return 0;
}
