// Spike state, shared by every window (all windows of an nsh app render on one engine).
import { platform, signal, Storage, windowSize } from "nsh";
import { createNavStack } from "nsh/base";
import { itemsOf, registerColumn, AUTHORS, type Author, type ColumnType, type Item, type Post } from "./data";
import type { IconName } from "./ui";

// ---- where the deck exists: desktops only ----
const isDesktopOS = platform.os === "macos" || platform.os === "linux" || platform.os === "windows";
const desktopSignal = signal(isDesktopOS);
/** macOS, Linux, Windows. (A screenshot run in a browser sets storage `spike.desktop` to "1" to draw the desktop layout.) */
export const DESKTOP_OS = () => desktopSignal();
Storage.getItem("spike.desktop").then((v) => v === "1" && desktopSignal.set(true)).catch(() => {});
export const NARROW = 900;
export const layoutPref = signal<"deck" | "classic">("classic");
export const narrow = () => windowSize().width < NARROW;
/** Deck mode: a desktop, wide enough, and the user switched to the deck. Otherwise the classic single-column shell (the existing bsky-nsh app), with no toggle outside desktop ≥ 900pt. */
export const deckMode = () => DESKTOP_OS() && !narrow() && layoutPref() === "deck";

// ---- columns ----
export type WidthKey = "S" | "M" | "L";
export const WIDTHS: Record<WidthKey, number> = { S: 320, M: 380, L: 480 };
export const WIDTH_KEYS: WidthKey[] = ["S", "M", "L"];
export const MAX_COLUMNS = 8;
export const GUTTER = 8;

export interface Column {
  id: string;
  type: ColumnType;
  title: string;
  subtitle: string;
  icon: IconName;
  width: WidthKey;
  profile?: number;
}

export const COLUMN_KINDS: { type: ColumnType; title: string; subtitle: string; icon: IconName; hint: string }[] = [
  { type: "home", title: "Home", subtitle: "Following", icon: "home", hint: "Your timeline" },
  { type: "notifications", title: "Notifications", subtitle: "Likes, reposts, replies", icon: "bell", hint: "What happened to your posts" },
  { type: "feed", title: "Science", subtitle: "Feed by @science.feeds", icon: "hash", hint: "A custom feed" },
  { type: "list", title: "Friends", subtitle: "List · 48 people", icon: "list", hint: "A list's members" },
  { type: "search", title: "#bluesky", subtitle: "Search · latest", icon: "search", hint: "A saved search" },
  { type: "profile", title: "Maya Okafor", subtitle: "@maya.codes", icon: "person", hint: "One account's posts" },
];

let seq = 0;
function make(type: ColumnType, over: Partial<Column> = {}): Column {
  const kind = COLUMN_KINDS.find((k) => k.type === type)!;
  const id = `${type}${++seq}`;
  const col: Column = { id, type, title: kind.title, subtitle: kind.subtitle, icon: kind.icon, width: "M", ...over };
  registerColumn(id, type, col.profile !== undefined ? AUTHORS[col.profile] : undefined);
  return col;
}
export const columns = signal<Column[]>([
  make("home"),
  make("notifications"),
  make("feed", { title: "Discover", subtitle: "Feed by @bsky.app", icon: "compass" }),
  make("feed", { title: "Science", subtitle: "Feed by @science.feeds", icon: "flask" }),
  make("list"),
]);

export function addColumn(type: ColumnType) {
  if (columns().length >= MAX_COLUMNS) return false;
  const n = columns().filter((c) => c.type === type).length;
  const profile = type === "profile" ? (1 + n) % AUTHORS.length : undefined;
  const over: Partial<Column> = profile !== undefined ? { title: AUTHORS[profile].name, subtitle: `@${AUTHORS[profile].handle}`, profile } : {};
  columns.update((c) => [...c, make(type, over)]);
  return true;
}
export function removeColumn(id: string) {
  columns.update((c) => c.filter((x) => x.id !== id));
}
export function moveColumn(id: string, delta: number) {
  columns.update((cols) => {
    const i = cols.findIndex((c) => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= cols.length) return cols;
    const next = [...cols];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
}
export function setWidth(id: string, width: WidthKey) {
  columns.update((cols) => cols.map((c) => (c.id === id ? { ...c, width } : c)));
}
export function cycleWidth(id: string) {
  const c = columns().find((x) => x.id === id);
  if (c) setWidth(id, WIDTH_KEYS[(WIDTH_KEYS.indexOf(c.width) + 1) % 3]);
}

/** Single-column mode: the column showing. */
export const singleId = signal<string>("");
export const currentSingle = () => columns().find((c) => c.id === singleId()) ?? columns()[0];

/** Rows of a column, made once per column. */

const rowCacheSignals = new Map<string, ReturnType<typeof signal<Item[]>>>();
export function rowsFor(col: Column) {
  let r = rowCacheSignals.get(col.id);
  if (!r) {
    r = signal<Item[]>(itemsOf(col.id, col.type, col.profile !== undefined ? AUTHORS[col.profile] : undefined));
    rowCacheSignals.set(col.id, r);
  }
  return r;
}
/** Fake posting: the new post goes to the top of the Home column (and the classic Home timeline uses the same rows). */
/** The Home column's rows (signal), so a new post can be put at its top. */
export const homeColumnRows = () => {
  const home = columns().find((c) => c.type === "home");
  return home ? rowsFor(home) : signal<Item[]>([]);
};
export function prependToHome(post: Post) {
  const r = homeColumnRows();
  r.set([{ kind: "post", post }, ...(r() ?? [])]);
}
registerColumn("c-following", "home");

/** The first column visible in the deck (for the rail's highlight) and a request to scroll to a column. */
export const visibleFrom = signal(0);
export const scrollRequest = signal<{ id: string; n: number } | null>(null);
export function scrollToColumn(id: string) {
  scrollRequest.set({ id, n: (scrollRequest()?.n ?? 0) + 1 });
}
export function offsetOf(id: string) {
  let x = GUTTER;
  for (const c of columns()) {
    if (c.id === id) return x - GUTTER;
    x += WIDTHS[c.width] + GUTTER;
  }
  return 0;
}

// ---- appearance / debug ----
export type LookChoice = "system" | "omarchy";
export const debug = signal(false);
export const lastOpen = signal("");

// ---- interactions (local, optimistic) ----
export interface Inter { liked: boolean; reposted: boolean }
export const inter = signal<Record<string, Inter>>({});
export function toggle(key: string, field: keyof Inter, base: boolean) {
  const cur = inter()[key] ?? { liked: false, reposted: false };
  const was = key in inter() ? cur[field] : base;
  inter.update((m) => ({ ...m, [key]: { liked: cur.liked, reposted: cur.reposted, [field]: !was } }));
}

// ---- detail windows ----
export type DetailRoute = { kind: "post"; key: string } | { kind: "profile"; author: number };
const stacks = new Map<string, ReturnType<typeof createNavStack<DetailRoute>>>();
export function stackOf(windowId: string) {
  let s = stacks.get(windowId);
  if (!s) {
    s = createNavStack<DetailRoute>([]);
    stacks.set(windowId, s);
  }
  return s;
}
export const SHARED_DETAIL = "detail";
export const newWindowPerClick = signal(false);
export const extraWindows = signal<string[]>([]);
/** Set when the host cannot open windows: the detail shows inside the main window. */
export const panel = signal<{ stackId: string } | null>(null);
/** Filled by Detail.tsx (which holds the JSX the window renders). */
export const detail: { open: (route: DetailRoute, forceNew?: boolean) => void } = { open: () => {} };
/** Filled by Classic.tsx: in the classic shell a post or profile is pushed on the tab's own stack, as in bsky-nsh. */
export const classicNav: { open: (route: DetailRoute) => void } = { open: () => {} };
/** Where a post or profile opens: a pop-up window from the deck, the in-app stack from the classic shell. */
export const openPost = (key: string, forceNew = false) =>
  deckMode() ? detail.open({ kind: "post", key }, forceNew) : classicNav.open({ kind: "post", key });
export const openProfile = (author: Author, forceNew = false) =>
  deckMode() ? detail.open({ kind: "profile", author: author.n }, forceNew) : classicNav.open({ kind: "profile", author: author.n });

// ---- composer ----
export interface ComposerState { replyTo?: Post; quote?: Post }
export const composer = signal<ComposerState | null>(null);
/** The composer is showing in its own window (deck mode); otherwise, when `composer` is set, it is a dialog. */
export const composerWindowOpen = signal(false);
