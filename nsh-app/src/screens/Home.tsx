import { signal, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { openThread } from "../state";
import { TabStrip } from "../ui";
import type * as T from "../types";

type FeedTab = "following" | "discover";
const LABELS: Record<FeedTab, string> = { following: "Following", discover: "Discover" };
const keyOf = (i: T.FeedViewPost) => i.post.uri + (i.reason?.by?.did ?? "");

function feedPager(which: FeedTab) {
  return createPager<T.FeedViewPost>(async (cursor) => {
    const page = which === "following" ? await api.getTimeline(cursor) : await api.getFeed(api.DISCOVER_FEED, cursor);
    return { items: page.feed, cursor: page.cursor };
  }, keyOf);
}

export const homeFeed = signal<FeedTab>("discover");

export function Home() {
  homeFeed.set(api.session() ? "following" : "discover");
  // One pager per feed, kept, so switching back keeps the scroll and the items.
  const pagers = { following: feedPager("following"), discover: feedPager("discover") };
  const tabs = (): FeedTab[] => (api.session() ? ["following", "discover"] : ["discover"]);

  const feed = (which: FeedTab) => (
    <View class="flex-1" style={{ display: homeFeed() === which ? "flex" : "none" }}>
      <PagedList
        pager={pagers[which]}
        testID={`${which}-feed`}
        keyOf={keyOf}
        visible={() => homeFeed() === which}
        onOpen={(i) => openThread(i.post.uri)}
        postOf={(i) => i.post}
      >
        {(item) => <FeedPost item={item()} />}
      </PagedList>
    </View>
  );

  return (
    <View class="flex-1 bg-background">
      <TabStrip tabs={tabs()} value={homeFeed()} label={(t) => LABELS[t]} onChange={(t) => homeFeed.set(t)} />
      <If when={api.session()}>{feed("following")}</If>
      {feed("discover")}
    </View>
  );
}
