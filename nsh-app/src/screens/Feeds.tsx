// Custom feeds: a feed's page (header with like / save / pin, then the feed), the account's saved feeds
// and lists, and suggested feeds to find more.
import { Image, resource, Scroll, signal, Text, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { loadPreferences, savedFeedOf, savedFeeds, savedFeedsChanged, setSavedFeed, withoutMutedWords } from "../prefs";
import { openFeed, openList, openProfile, openThread, showToast } from "../state";
import { isOmarchy, pressCls } from "../look";
import { ErrorText, PrimaryButton, Spinner } from "../ui";
import type * as T from "../types";

const Thumb = (props: { src?: string; size: number }) => (
  <Image
    src={props.src || ""}
    class={isOmarchy() ? "rounded-(--radius) bg-muted" : "rounded-lg bg-muted"}
    style={{ width: props.size, height: props.size, objectFit: "cover" }}
  />
);

/** A feed in a list of feeds. */
function FeedRow(props: { name: string; by?: string; avatar?: string; pinned?: boolean; onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={`Feed ${props.name}`}
      onPress={props.onPress}
      class={`flex-row items-center gap-3 border-b border-border px-4 py-3 ${pressCls()}`}
    >
      <Thumb src={props.avatar} size={44} />
      <View class="flex-1">
        <Text class="text-base font-bold text-foreground">{props.name}</Text>
        <If when={props.by}>
          <Text class="text-sm text-muted-foreground">{props.by}</Text>
        </If>
      </View>
      <If when={props.pinned}>
        <Text class="text-sm text-muted-foreground">Pinned</Text>
      </If>
    </View>
  );
}

/** Like, save and pin: what the signed-in account does with a feed. Pinning also saves; unsaving also unpins. */
function FeedActions(props: { feed: T.GeneratorView }) {
  const g = () => props.feed;
  const like = signal<string | undefined>(g().viewer?.like);
  const likes = signal(g().likeCount ?? 0);
  const state = () => {
    savedFeedsChanged();
    const i = savedFeedOf(g().uri);
    return i ? (i.pinned ? "pinned" : "saved") : null;
  };
  const busy = signal(false);
  const set = async (next: "pinned" | "saved" | null) => {
    if (busy()) return;
    busy.set(true);
    try {
      await setSavedFeed("feed", g().uri, next);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      busy.set(false);
    }
  };
  const toggleLike = async () => {
    const cur = like();
    try {
      if (cur) {
        like.set(undefined);
        likes.update((n) => Math.max(0, n - 1));
        await api.deleteRecord(cur);
      } else {
        like.set("pending");
        likes.update((n) => n + 1);
        like.set((await api.likeFeed(g())).uri);
      }
    } catch (e) {
      like.set(cur);
      likes.set(g().likeCount ?? 0);
      showToast((e as Error).message);
    }
  };
  return (
    <View class="mt-2 flex-row flex-wrap items-center gap-2">
      <PrimaryButton small variant="outline" label={like() ? "Unlike feed" : "Like feed"} onPress={toggleLike} />
      <Text class="text-sm text-muted-foreground">{likes()} {likes() === 1 ? "like" : "likes"}</Text>
      <PrimaryButton small variant={state() ? "secondary" : "primary"} label={state() ? "Remove feed" : "Save feed"} onPress={() => set(state() ? null : "saved")} />
      <If when={state()}>
        <PrimaryButton small variant="outline" label={state() === "pinned" ? "Unpin feed" : "Pin feed"} onPress={() => set(state() === "pinned" ? "saved" : "pinned")} />
      </If>
    </View>
  );
}

function FeedHeader(props: { feed: T.GeneratorView }) {
  const g = () => props.feed;
  return (
    <View class="gap-1 border-b border-border px-4 py-4">
      <View class="flex-row items-center gap-3">
        <Thumb src={g().avatar} size={64} />
        <View class="flex-1">
          <Text class="text-xl font-bold text-foreground">{g().displayName}</Text>
          <Text class="text-sm text-muted-foreground" onPress={() => openProfile(g().creator.did)}>
            Feed by @{g().creator.handle}
          </Text>
        </View>
      </View>
      <If when={g().description}>
        <Text class="mt-1 text-[15px] text-foreground">{g().description}</Text>
      </If>
      <If when={api.session()}>
        <FeedActions feed={g()} />
      </If>
    </View>
  );
}

const keyOf = (i: T.FeedViewPost) => i.post.uri + (i.reason?.by?.did ?? "");

/** A feed's page: its header, then the feed. */
export function FeedPage(props: { uri: string }) {
  const feed = resource(
    () => props.uri,
    async (uri) => {
      await loadPreferences().catch(() => []);
      return (await api.getFeedGenerator(uri)).view;
    },
  );
  return (
    <View class="flex-1 bg-background">
      <If when={feed.error()}>{() => <ErrorText error={feed.error()} onRetry={() => feed.refetch()} />}</If>
      <If when={feed()} else={<If when={!feed.error()}><Spinner /></If>}>
        {(g) => <FeedBody feed={g()} />}
      </If>
    </View>
  );
}

function FeedBody(props: { feed: T.GeneratorView }) {
  const pager = createPager<T.FeedViewPost>(async (cursor) => {
    const page = await api.getFeed(props.feed.uri, cursor);
    return { items: withoutMutedWords(page.feed, api.session()?.did), cursor: page.cursor };
  }, keyOf);
  return (
    <PagedList
      pager={pager}
      testID="feed-page"
      keyOf={keyOf}
      emptyText="Nothing in this feed right now."
      header={<FeedHeader feed={props.feed} />}
      onOpen={(i) => openThread(i.post.uri)}
      postOf={(i) => i.post}
    >
      {(item) => <FeedPost item={item()} />}
    </PagedList>
  );
}

interface SavedRow {
  uri: string;
  kind: "feed" | "list";
  name: string;
  by?: string;
  avatar?: string;
  pinned: boolean;
}

async function loadSaved(): Promise<SavedRow[]> {
  await loadPreferences();
  const items = savedFeeds().filter((i) => i.type === "feed" || i.type === "list");
  const feedUris = items.filter((i) => i.type === "feed").map((i) => i.value);
  const names = new Map<string, SavedRow>();
  await Promise.all([
    feedUris.length &&
      api.getFeedGenerators(feedUris).then((r) =>
        r.feeds.forEach((g) => names.set(g.uri, { uri: g.uri, kind: "feed", name: g.displayName, by: `Feed by @${g.creator.handle}`, avatar: g.avatar, pinned: false })),
      ),
    ...items
      .filter((i) => i.type === "list")
      .map((i) =>
        api.getList(i.value).then(
          (r) => names.set(i.value, { uri: i.value, kind: "list", name: r.list.name, by: `List by @${r.list.creator.handle}`, avatar: r.list.avatar, pinned: false }),
          () => {},
        ),
      ),
  ]);
  return items.flatMap((i) => (names.has(i.value) ? [{ ...names.get(i.value)!, pinned: i.pinned }] : []));
}

/** The account's saved feeds and lists, and suggested feeds. */
export function Feeds() {
  const saved = resource(() => savedFeedsChanged(), () => loadSaved());
  const suggested = resource(() => "suggested", () => api.getSuggestedFeeds().then((r) => r.feeds));
  return (
    <Scroll class="flex-1 bg-background" testID="feeds">
      <Text class="px-4 pb-1 pt-4 text-base font-bold text-foreground">My feeds</Text>
      <Text class="px-4 pb-2 text-sm text-muted-foreground">Pinned feeds are tabs on Home.</Text>
      <If when={saved.error()}>{() => <ErrorText error={saved.error()} onRetry={() => saved.refetch()} />}</If>
      <If when={saved()} else={<If when={!saved.error()}><Spinner /></If>}>
        {(rows) => (
          <>
            <If when={rows().length === 0}>
              <Text class="px-4 py-3 text-sm text-muted-foreground">No saved feeds yet.</Text>
            </If>
            <Each of={rows()} key={(r) => r.uri}>
              {(r) => (
                <FeedRow
                  name={r().name}
                  by={r().by}
                  avatar={r().avatar}
                  pinned={r().pinned}
                  onPress={() => (r().kind === "list" ? openList(r().uri) : openFeed(r().uri))}
                />
              )}
            </Each>
          </>
        )}
      </If>
      <Text class="px-4 pb-1 pt-6 text-base font-bold text-foreground">Discover new feeds</Text>
      <If when={suggested()} else={<If when={!suggested.error()}><Spinner /></If>}>
        {(feeds) => (
          <Each of={feeds()} key={(g) => g.uri}>
            {(g) => <FeedRow name={g().displayName} by={`Feed by @${g().creator.handle}`} avatar={g().avatar} onPress={() => openFeed(g().uri)} />}
          </Each>
        )}
      </If>
      <View class="h-24" />
    </Scroll>
  );
}
