import { effect, signal, Text, View, type InputRef } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { openProfile, openThread, searchFocus } from "../state";
import { isMaterial, isOmarchy, pressCls, ripple } from "../look";
import { Avatar, displayName, Icon, Kbd, TabStrip } from "../ui";
import type * as T from "../types";

type Kind = "posts" | "people";
type Row = { kind: "post"; post: T.PostView } | { kind: "actor"; actor: T.ProfileView };

export function ActorRow(props: { actor: T.ProfileView }) {
  const a = () => props.actor;
  return (
    <View onPress={() => openProfile(a().did)} android={ripple()} class={`flex-row gap-3 border-b border-border px-4 py-3 ${pressCls()}`}>
      <Avatar src={a().avatar} />
      <View class="flex-1">
        <Text class="line-clamp-1 text-[15px] font-bold text-foreground">
          {displayName(a())}
        </Text>
        <Text class="line-clamp-1 text-sm text-muted-foreground">
          @{a().handle}
        </Text>
        <If when={a().description}>
          <Text class="line-clamp-2 mt-1 text-sm text-foreground">
            {a().description}
          </Text>
        </If>
      </View>
    </View>
  );
}

export function Search(props: { initialQuery?: string }) {
  const draft = signal(props.initialQuery ?? "");
  const query = signal(props.initialQuery ?? "");
  const kind = signal<Kind>("posts");

  const pager = createPager<Row>(
    async (cursor) => {
      const q = query().trim();
      if (!q) return { items: [] };
      if (kind() === "people") {
        const r = await api.searchActors(q, cursor);
        return { items: r.actors.map((actor) => ({ kind: "actor" as const, actor })), cursor: r.cursor };
      }
      // searchPosts needs auth on the public AppView for some queries; fall back to people if it refuses.
      const r = await api.searchPosts(q, cursor);
      return { items: r.posts.map((post) => ({ kind: "post" as const, post })), cursor: r.cursor };
    },
    (r) => (r.kind === "post" ? r.post.uri : r.actor.did),
  );

  let input: InputRef | undefined;
  let seen = searchFocus();
  effect(() => {
    if (searchFocus() !== seen) {
      seen = searchFocus();
      input?.focus();
    }
  });

  const submit = () => {
    query.set(draft());
    pager.reload();
  };

  return (
    <View class="flex-1 bg-background">
      <View classList={{ "gap-2 p-3": true, "border-b border-border": !isMaterial() }}>
        <View
          classList={{
            // Material 3's search bar: a full pill on a tonal surface. Omarchy's: an outlined field, its corners the windows'.
            "h-14 rounded-full bg-muted px-5": isMaterial(),
            "h-9 rounded-(--radius) border border-input px-3 focus-within:border-primary": isOmarchy(),
            "h-10 rounded-full bg-muted px-3.5": !isMaterial() && !isOmarchy(),
          }}
          class="flex-row items-center gap-2"
        >
          <Icon name="search" size={isOmarchy() ? 15 : 18} />
          <Input
            ref={(r) => (input = r)}
            class="h-full flex-1 text-[15px] text-foreground placeholder:text-muted-foreground"
            placeholder="Search posts, people and #tags"
            value={draft()}
            onChange={({ value }) => draft.set(value)}
            onSubmit={submit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            testID="search-input"
          />
          <If when={isOmarchy()}>
            <Kbd keys="/" />
          </If>
        </View>
      </View>
      <TabStrip
        tabs={["posts", "people"] as Kind[]}
        value={kind()}
        label={(k) => (k === "posts" ? "Posts" : "People")}
        onChange={(k) => {
          kind.set(k);
          if (query()) pager.reload();
        }}
      />
      <PagedList
        pager={pager}
        testID="search-results"
        keyOf={(r) => (r.kind === "post" ? r.post.uri : r.actor.did)}
        emptyText={query() ? "No results." : "Search for posts, people and hashtags."}
        onOpen={(r) => (r.kind === "post" ? openThread(r.post.uri) : openProfile(r.actor.did))}
        postOf={(r) => (r.kind === "post" ? r.post : undefined)}
      >
        {(row) => (row().kind === "post" ? <FeedPost item={{ post: (row() as { post: T.PostView }).post }} /> : <ActorRow actor={(row() as { actor: T.ProfileView }).actor} />)}
      </PagedList>
    </View>
  );
}
