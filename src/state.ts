// App-wide state: tabs, navigation stacks, optimistic post interactions, the composer.
import { platform, setColorScheme, signal, Storage } from "nsh";
import { createNavStack, type NavStackState } from "nsh/base";
import * as api from "./api";
import * as oauth from "./oauth";
import type * as T from "./types";

export type Route =
  | { name: "root" }
  | { name: "profile"; actor: string }
  | { name: "thread"; uri: string }
  | { name: "search"; q: string }
  | { name: "settings" }
  | { name: "people"; kind: PeopleKind; subject: string }
  | { name: "quotes"; uri: string }
  | { name: "saved" }
  | { name: "editProfile"; displayName: string; description: string }
  | { name: "feedPrefs" }
  | { name: "threadPrefs" }
  | { name: "languages" }
  | { name: "mutedWords" }
  | { name: "list"; uri: string }
  | { name: "feed"; uri: string }
  | { name: "feeds" };

/** Lists of accounts: an account's followers and follows; who liked or reposted a post; the user's mutes and blocks. */
export type PeopleKind = "followers" | "follows" | "likes" | "reposts" | "mutes" | "blocks";

export type Tab = "home" | "search" | "notifications" | "profile";
export const TABS: Tab[] = ["home", "search", "notifications", "profile"];

export const tab = signal<Tab>("home");
export const stacks: Record<Tab, NavStackState<Route>> = {
  home: createNavStack<Route>([{ name: "root" }]),
  search: createNavStack<Route>([{ name: "root" }]),
  notifications: createNavStack<Route>([{ name: "root" }]),
  profile: createNavStack<Route>([{ name: "root" }]),
};

export const nav = () => stacks[tab()];
/** Opens a page: on the tab showing, or in the deck's detail window. */
export const push = (r: Route) => (deckMode() ? openDetail(r) : nav().push(r));
export const pop = () => nav().pop();
export const openProfile = (actor: string) => push({ name: "profile", actor });
export const openFeed = (uri: string) => push({ name: "feed", uri });
export const openList = (uri: string) => push({ name: "list", uri });
export const openThread = (uri: string) => push({ name: "thread", uri });

/** Switching to the tab already shown goes back to its first page, as the official app does. */
export function selectTab(t: Tab) {
  if (tab() === t) stacks[t].popToRoot();
  else tab.set(t);
}

export const unread = signal(0);
export async function pollUnread() {
  if (!api.session()) return unread.set(0);
  try {
    unread.set((await api.getUnreadCount()).count);
  } catch {
    // offline: keep the last count
  }
}

// ---- optimistic interactions, by post uri (list rows are recycled, so state lives here) ----

export interface Interaction {
  like?: string;
  repost?: string;
  likeCount: number;
  repostCount: number;
  bookmarked: boolean;
}
export const interactions = signal<Record<string, Interaction>>({});

export function interactionOf(p: T.PostView): Interaction {
  return (
    interactions()[p.uri] ?? {
      like: p.viewer?.like,
      repost: p.viewer?.repost,
      likeCount: p.likeCount ?? 0,
      repostCount: p.repostCount ?? 0,
      bookmarked: !!p.viewer?.bookmarked,
    }
  );
}

function setInteraction(uri: string, next: Interaction) {
  interactions.update((m) => ({ ...m, [uri]: next }));
}

export const toast = signal<string | null>(null);
let toastTimer = 0;
export function showToast(message: string) {
  toast.set(message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.set(null), 2600);
}

function needsAuth() {
  if (api.session()) return false;
  showToast("Sign in to interact with posts");
  return true;
}

export async function toggleLike(p: T.PostView) {
  if (needsAuth()) return;
  const cur = interactionOf(p);
  if (cur.like) {
    setInteraction(p.uri, { ...cur, like: undefined, likeCount: cur.likeCount - 1 });
    try {
      await api.deleteRecord(cur.like);
    } catch (e) {
      setInteraction(p.uri, cur);
      showToast(String((e as Error).message));
    }
  } else {
    setInteraction(p.uri, { ...cur, like: "pending", likeCount: cur.likeCount + 1 });
    try {
      const { uri } = await api.like(p);
      setInteraction(p.uri, { ...interactionOf(p), like: uri });
    } catch (e) {
      setInteraction(p.uri, cur);
      showToast(String((e as Error).message));
    }
  }
}

export async function toggleBookmark(p: T.PostView) {
  if (needsAuth()) return;
  const cur = interactionOf(p);
  setInteraction(p.uri, { ...cur, bookmarked: !cur.bookmarked });
  try {
    await (cur.bookmarked ? api.unbookmark(p) : api.bookmark(p));
    showToast(cur.bookmarked ? "Removed from saved posts" : "Post saved");
  } catch (e) {
    setInteraction(p.uri, { ...interactionOf(p), bookmarked: cur.bookmarked });
    showToast(String((e as Error).message));
  }
}

export async function toggleRepost(p: T.PostView) {
  if (needsAuth()) return;
  const cur = interactionOf(p);
  if (cur.repost) {
    setInteraction(p.uri, { ...cur, repost: undefined, repostCount: cur.repostCount - 1 });
    try {
      await api.deleteRecord(cur.repost);
    } catch (e) {
      setInteraction(p.uri, cur);
      showToast(String((e as Error).message));
    }
  } else {
    setInteraction(p.uri, { ...cur, repost: "pending", repostCount: cur.repostCount + 1 });
    try {
      const { uri } = await api.repost(p);
      setInteraction(p.uri, { ...interactionOf(p), repost: uri });
      showToast("Reposted");
    } catch (e) {
      setInteraction(p.uri, cur);
      showToast(String((e as Error).message));
    }
  }
}

// ---- composer ----

export interface ComposerState {
  replyTo?: T.PostView;
  quote?: T.PostView;
}
export const composer = signal<ComposerState | null>(null);
export function openComposer(state: ComposerState = {}) {
  if (needsAuth()) return;
  composer.set(state);
}

/** Bumped after the user edits their profile, so it shows again. */
export const profileSavedAt = signal(0);

/** Bumped after the user posts, so feeds refresh. */
export const postedAt = signal(0);

/** Bumped to put the keyboard in the search field (`/`). */
export const searchFocus = signal(0);

// ---- appearance (the app's own light / dark choice; Omarchy follows its desktop theme instead) ----

export type Appearance = "system" | "light" | "dark";
const APPEARANCE_KEY = "bsky.appearance";
export const appearance = signal<Appearance>("system");

export async function loadAppearance() {
  const v = await Storage.getItem(APPEARANCE_KEY).catch(() => null);
  if (v === "light" || v === "dark") setAppearance(v, false);
}

export function setAppearance(v: Appearance, save = true) {
  appearance.set(v);
  setColorScheme(v);
  if (save) Storage.setItem(APPEARANCE_KEY, v).catch(() => {});
}

// ---- OAuth client: production (default) or the localhost development client ----

const OAUTH_CLIENT_KEY = "bsky.oauthClient";
export const oauthClient = signal<oauth.OAuthClientKind>("production");

let oauthClientLoaded: Promise<void> | null = null;
/** Reads the stored choice once; a sign-in waits for it so it uses the client the user picked. */
export function loadOAuthClient(): Promise<void> {
  oauthClientLoaded ??= readOAuthClient();
  return oauthClientLoaded;
}

async function readOAuthClient() {
  const v = await Storage.getItem(OAUTH_CLIENT_KEY).catch(() => null);
  if (v === "localhost") setOAuthClient("localhost", false);
}

export function setOAuthClient(kind: oauth.OAuthClientKind, save = true) {
  oauthClient.set(kind);
  oauth.setOAuthClient(kind);
  if (save) Storage.setItem(OAUTH_CLIENT_KEY, kind).catch(() => {});
}

// ---- layout: classic (tabs, one column) or the deck (columns side by side, desktops only) ----

export type Layout = "classic" | "deck";
const LAYOUT_KEY = "bsky.layout";
/** The deck needs this much width; a narrower main window shows the classic layout, keeping the choice. */
export const DECK_MIN_WIDTH = 900;
export const layoutPref = signal<Layout>("classic");
/** The main window's width (the app sets it from the main window, as other windows have sizes of their own). */
export const mainWidth = signal(0);
export const canDeck = () => platform.desktop && mainWidth() >= DECK_MIN_WIDTH;
export const deckMode = () => canDeck() && layoutPref() === "deck";

export async function loadLayout() {
  const v = await Storage.getItem(LAYOUT_KEY).catch(() => null);
  if (v === "deck") layoutPref.set("deck");
}

export function setLayout(v: Layout) {
  layoutPref.set(v);
  closeDetail();
  Storage.setItem(LAYOUT_KEY, v).catch(() => {});
}

/** The deck's detail window: the pages it shows, one stack, as the tabs have. */
export const detailStack = createNavStack<Route>([]);
export const detailOpen = signal(false);

export function openDetail(r: Route) {
  if (detailOpen()) detailStack.push(r);
  else detailStack.setRoutes([r]);
  detailOpen.set(true);
}

export function closeDetail() {
  detailOpen.set(false);
  detailStack.setRoutes([]);
}
