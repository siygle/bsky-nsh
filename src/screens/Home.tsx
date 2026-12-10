import { effect, resource, signal, untracked, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList, type Pager } from "../Feed";
import { FeedPost } from "../Post";
import { homeFeedPref, loadPreferences, SAVED_FEEDS, savedFeedsChanged, tuneTimeline, withoutMutedWords } from "../prefs";
import { openThread } from "../state";
import { TabStrip } from "../ui";
import type * as T from "../types";

/** A feed on Home: the Following timeline, a feed generator or a list. */
export interface HomeTab {
  id: string;
  label: string;
  /** A feed generator's at-uri; none for the timeline. */
  feed?: string;
  /** A list's at-uri: its members' posts. */
  list?: string;
}

export const FOLLOWING: HomeTab = { id: "following", label: "Following" };
export const DISCOVER: HomeTab = { id: "discover", label: "Discover", feed: api.DISCOVER_FEED };
export const feedKey = (i: T.FeedViewPost) => i.post.uri + (i.reason?.by?.did ?? "");

/** The pages of a Home feed: the timeline with the Following feed's filters, a feed generator or a list; muted words hidden. */
export function feedPager(t: { feed?: string; list?: string }) {
  return createPager<T.FeedViewPost>(async (cursor) => {
    if (t.feed || t.list) {
      const [page] = await Promise.all([t.list ? api.getListFeed(t.list, cursor) : api.getFeed(t.feed!, cursor), loadPreferences().catch(() => [])]);
      return { items: withoutMutedWords(page.feed, api.session()?.did), cursor: page.cursor };
    }
    await loadPreferences().catch(() => []);
    // A page the filters empty would end the list: read on, a few pages at most.
    for (let n = 0; ; n++) {
      const page = await api.getTimeline(cursor);
      const items = withoutMutedWords(tuneTimeline(page.feed, homeFeedPref(), api.session()?.did), api.session()?.did);
      if (items.length || !page.cursor || n === 2) return { items, cursor: page.cursor };
      cursor = page.cursor;
    }
  }, feedKey);
}

/** The account's pinned feeds, in its order (`savedFeedsPrefV2`), as the official app's Home tabs.
 *  Feeds and lists that don't load are dropped. */
export async function pinnedTabs(): Promise<HomeTab[]> {
  const preferences = await loadPreferences();
  const pref = preferences.find((p) => p.$type === SAVED_FEEDS) as { items?: T.SavedFeed[] } | undefined;
  const pinned = (pref?.items ?? []).filter((i) => i.pinned && (i.type === "timeline" || i.type === "feed" || i.type === "list"));
  if (!pinned.length) return [FOLLOWING, DISCOVER];
  const uris = pinned.filter((i) => i.type === "feed").map((i) => i.value);
  const names = new Map<string, string>();
  const lists = pinned.filter((i) => i.type === "list").map((i) => i.value);
  await Promise.all([
    uris.length && api.getFeedGenerators(uris).then((r) => r.feeds.forEach((g) => names.set(g.uri, g.displayName))),
    ...lists.map((l) => api.getList(l).then((r) => names.set(l, r.list.name), () => {})),
  ]);
  const tabs: HomeTab[] = [];
  for (const i of pinned) {
    if (i.type === "timeline") tabs.push(FOLLOWING);
    else if (names.has(i.value))
      tabs.push({ id: i.value, label: names.get(i.value)!, ...(i.type === "list" ? { list: i.value } : { feed: i.value }) });
  }
  return tabs.length ? tabs : [FOLLOWING, DISCOVER];
}

export const homeFeed = signal<string>("discover");
export const homeTabs = signal<HomeTab[]>([DISCOVER]);
/** The user picked a feed: loading the pinned feeds doesn't move them off it. */
let chosen = false;

/** `[` / `]`: the previous / next Home feed. */
export function cycleHomeFeed(delta: number) {
  chosen = true;
  const tabs = homeTabs();
  const at = Math.max(0, tabs.findIndex((t) => t.id === homeFeed()));
  homeFeed.set(tabs[(at + delta + tabs.length) % tabs.length].id);
}

export function Home() {
  // Signed in: the pinned feeds (Following and Discover until they load, or if they don't); signed out: Discover.
  const tabs = resource(
    () => `${api.session()?.did ?? ""}|${savedFeedsChanged()}`,
    async (key) => (key.split("|")[0] ? pinnedTabs().catch(() => [FOLLOWING, DISCOVER]) : [DISCOVER]),
  );
  const shown = () => tabs() ?? (api.session() ? [FOLLOWING, DISCOVER] : [DISCOVER]);
  const pagers = new Map<string, Pager<T.FeedViewPost>>();
  const pagerOf = (t: HomeTab) => {
    let p = pagers.get(t.id);
    if (!p) pagers.set(t.id, (p = feedPager(t)));
    return p;
  };
  // The first feed shows, as the official app's, until the user picks one.
  chosen = false;
  effect(() => {
    const list = shown();
    homeTabs.set(list);
    if (!chosen || !list.some((t) => t.id === untracked(homeFeed))) homeFeed.set(list[0].id);
  });
  const current = () => {
    const list = shown();
    const id = homeFeed();
    return list.some((t) => t.id === id) ? id : list[0].id;
  };

  return (
    <View class="flex-1 bg-background">
      <TabStrip tabs={shown().map((t) => t.id)} value={current()} label={(id) => shown().find((t) => t.id === id)?.label ?? id} onChange={(id) => {
          chosen = true;
          homeFeed.set(id);
        }} />
      <Each of={shown()} key={(t) => t.id}>
        {(t) => (
          // One pager per feed, kept, so switching back keeps the scroll and the items.
          <View class="flex-1" style={{ display: current() === t().id ? "flex" : "none" }}>
            <PagedList
              pager={pagerOf(t())}
              testID={t().list ? `list-${t().list}` : t().feed ? (t().id === DISCOVER.id ? "discover-feed" : `feed-${t().feed}`) : "following-feed"}
              keyOf={feedKey}
              visible={() => current() === t().id}
              onOpen={(i) => openThread(i.post.uri)}
              postOf={(i) => i.post}
            >
              {(item) => <FeedPost item={item()} />}
            </PagedList>
          </View>
        )}
      </Each>
    </View>
  );
}
