import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { openProfile } from "../state";
import { Avatar, displayName, Icon } from "../ui";
import type * as T from "../types";

type Kind = "posts" | "people";
type Row = { kind: "post"; post: T.PostView } | { kind: "actor"; actor: T.ProfileView };

function ActorRow(props: { actor: T.ProfileView }) {
  const a = () => props.actor;
  return (
    <View onPress={() => openProfile(a().did)} class="flex-row gap-3 border-b border-border px-4 py-3 active:bg-muted/40">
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

  const submit = () => {
    query.set(draft());
    pager.reload();
  };

  return (
    <View class="flex-1 bg-background">
      <View class="gap-2 border-b border-border p-3">
        <View class="flex-row items-center gap-2 rounded-full bg-muted px-3.5">
          <Icon name="search" size={18} />
          <Input
            class="h-10 flex-1 text-[15px] text-foreground placeholder:text-muted-foreground"
            placeholder="Search posts, people and #tags"
            value={draft()}
            onChange={({ value }) => draft.set(value)}
            onSubmit={submit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            testID="search-input"
          />
        </View>
        <View class="flex-row gap-2">
          <Each of={["posts", "people"] as Kind[]}>
            {(k) => (
              <View
                role="tab"
                accessibilityState={{ selected: kind() === k() }}
                onPress={() => {
                  kind.set(k());
                  if (query()) pager.reload();
                }}
                classList={{ "bg-primary": kind() === k(), "bg-muted": kind() !== k() }}
                class="rounded-full px-3.5 py-1.5"
              >
                <Text classList={{ "text-primary-foreground": kind() === k(), "text-foreground": kind() !== k() }} class="text-sm font-semibold">
                  {k() === "posts" ? "Posts" : "People"}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </View>
      <PagedList
        pager={pager}
        testID="search-results"
        keyOf={(r) => (r.kind === "post" ? r.post.uri : r.actor.did)}
        emptyText={query() ? "No results." : "Search for posts, people and hashtags."}
      >
        {(row) => (row().kind === "post" ? <FeedPost item={{ post: (row() as { post: T.PostView }).post }} /> : <ActorRow actor={(row() as { actor: T.ProfileView }).actor} />)}
      </PagedList>
    </View>
  );
}
