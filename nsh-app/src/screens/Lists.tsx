// Lists of accounts: a list's page (its header, then the members' posts, or the members of a moderation list)
// and the row that opens one.
import { Image, resource, Text, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { openList, openProfile, openThread } from "../state";
import { isOmarchy, pressCls } from "../look";
import { ErrorText, Spinner } from "../ui";
import { ActorRow } from "./Search";
import type * as T from "../types";

export const isModList = (l: T.ListView) => l.purpose === "app.bsky.graph.defs#modlist";
const purposeLabel = (l: T.ListView) => (isModList(l) ? "Moderation list" : "List");

/** A list in a list of lists (a profile's Lists tab). */
export function ListRow(props: { list: T.ListView }) {
  const l = () => props.list;
  return (
    <View
      role="button"
      accessibilityLabel={`${purposeLabel(l())} ${l().name}`}
      onPress={() => openList(l().uri)}
      class={`flex-row items-center gap-3 border-b border-border px-4 py-3 ${pressCls()}`}
    >
      <Image
        src={l().avatar || ""}
        class={isOmarchy() ? "rounded-(--radius) bg-muted" : "rounded-lg bg-muted"}
        style={{ width: 44, height: 44, objectFit: "cover" }}
      />
      <View class="flex-1">
        <Text class="text-base font-bold text-foreground">{l().name}</Text>
        <Text class="text-sm text-muted-foreground">
          {purposeLabel(l())} by @{l().creator.handle}
        </Text>
      </View>
    </View>
  );
}

function ListHeader(props: { list: T.ListView }) {
  const l = () => props.list;
  return (
    <View class="gap-1 border-b border-border px-4 py-4">
      <View class="flex-row items-center gap-3">
        <Image
          src={l().avatar || ""}
          class={isOmarchy() ? "rounded-(--radius) bg-muted" : "rounded-xl bg-muted"}
          style={{ width: 64, height: 64, objectFit: "cover" }}
        />
        <View class="flex-1">
          <Text class="text-xl font-bold text-foreground">{l().name}</Text>
          <Text class="text-sm text-muted-foreground" onPress={() => openProfile(l().creator.did)}>
            {purposeLabel(l())} by @{l().creator.handle}
          </Text>
        </View>
      </View>
      <If when={l().description}>
        <Text class="mt-1 text-[15px] text-foreground">{l().description}</Text>
      </If>
      <If when={l().listItemCount !== undefined}>
        <Text class="text-sm text-muted-foreground">{l().listItemCount} {l().listItemCount === 1 ? "account" : "accounts"}</Text>
      </If>
    </View>
  );
}

/** A list's page: a curated list shows its members' posts, a moderation list its members. */
export function ListPage(props: { uri: string }) {
  const list = resource(() => props.uri, (uri) => api.getList(uri).then((r) => r.list));
  return (
    <View class="flex-1 bg-background">
      <If when={list.error()}>{() => <ErrorText error={list.error()} onRetry={() => list.refetch()} />}</If>
      <If when={list()} else={<If when={!list.error()}><Spinner /></If>}>
        {(l) => (isModList(l()) ? <Members list={l()} /> : <ListFeed list={l()} />)}
      </If>
    </View>
  );
}

function ListFeed(props: { list: T.ListView }) {
  const pager = createPager<T.FeedViewPost>(async (cursor) => {
    const page = await api.getListFeed(props.list.uri, cursor);
    return { items: page.feed, cursor: page.cursor };
  }, (i) => i.post.uri + (i.reason?.by?.did ?? ""));
  return (
    <PagedList
      pager={pager}
      testID="list-page"
      keyOf={(i) => i.post.uri + (i.reason?.by?.did ?? "")}
      emptyText="No posts from this list yet."
      header={<ListHeader list={props.list} />}
      onOpen={(i) => openThread(i.post.uri)}
      postOf={(i) => i.post}
    >
      {(item) => <FeedPost item={item()} />}
    </PagedList>
  );
}

function Members(props: { list: T.ListView }) {
  const pager = createPager<T.ProfileView>(async (cursor) => {
    const r = await api.getListMembers(props.list.uri, cursor);
    return { items: r.items.map((i) => i.subject), cursor: r.cursor };
  }, (a) => a.did);
  return (
    <PagedList
      pager={pager}
      testID="list-page"
      keyOf={(a) => a.did}
      emptyText="No accounts on this list."
      header={<ListHeader list={props.list} />}
      onOpen={(a) => openProfile(a.did)}
    >
      {(a) => <ActorRow actor={a()} />}
    </PagedList>
  );
}
