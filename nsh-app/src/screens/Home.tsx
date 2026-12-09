import { signal, Text, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import type * as T from "../types";

type FeedTab = "following" | "discover";

function feedPager(which: FeedTab) {
  return createPager<T.FeedViewPost>(
    async (cursor) => {
      const page = which === "following" ? await api.getTimeline(cursor) : await api.getFeed(api.DISCOVER_FEED, cursor);
      return { items: page.feed, cursor: page.cursor };
    },
    (i) => i.post.uri + (i.reason?.by?.did ?? ""),
  );
}

export function Home() {
  const current = signal<FeedTab>(api.session() ? "following" : "discover");
  // One pager per tab, kept, so switching back keeps the scroll and items.
  const pagers = { following: feedPager("following"), discover: feedPager("discover") };

  const tabs = () =>
    (api.session() ? (["following", "discover"] as FeedTab[]) : (["discover"] as FeedTab[])).map((t) => (
      <View
        role="tab"
        accessibilityLabel={t === "following" ? "Following" : "Discover"}
        accessibilityState={{ selected: current() === t }}
        onPress={() => current.set(t)}
        class="flex-1 items-center pt-3 active:bg-muted"
      >
        <Text classList={{ "text-foreground": current() === t, "text-muted-foreground": current() !== t }} class="pb-2.5 text-[15px] font-semibold">
          {t === "following" ? "Following" : "Discover"}
        </Text>
        <View class="h-[3px] w-12 rounded-full" classList={{ "bg-primary": current() === t }} />
      </View>
    ));

  return (
    <View class="flex-1 bg-background">
      <View class="flex-row border-b border-border">{tabs()}</View>
      <View class="flex-1" style={{ display: current() === "following" ? "flex" : "none" }}>
        <If when={api.session()}>
          <PagedList pager={pagers.following} testID="following-feed" keyOf={(i) => i.post.uri + (i.reason?.by?.did ?? "")}>
            {(item) => <FeedPost item={item()} />}
          </PagedList>
        </If>
      </View>
      <View class="flex-1" style={{ display: current() === "discover" ? "flex" : "none" }}>
        <PagedList pager={pagers.discover} testID="discover-feed" keyOf={(i) => i.post.uri + (i.reason?.by?.did ?? "")}>
          {(item) => <FeedPost item={item()} />}
        </PagedList>
      </View>
    </View>
  );
}
