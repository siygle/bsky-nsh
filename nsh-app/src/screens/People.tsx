// Lists of accounts (an account's followers and follows, who liked or reposted a post) and a post's quotes.
import * as api from "../api";
import { createPager, PagedList, type Page } from "../Feed";
import { FeedPost } from "../Post";
import { openProfile, openThread, type PeopleKind } from "../state";
import { ActorRow } from "./Search";
import type * as T from "../types";

export const PEOPLE_TITLES: Record<PeopleKind, string> = {
  followers: "Followers",
  follows: "Following",
  likes: "Liked by",
  reposts: "Reposted by",
  mutes: "Muted accounts",
  blocks: "Blocked accounts",
};

const LOADERS: Record<PeopleKind, (subject: string, cursor?: string) => Promise<Page<T.ProfileView>>> = {
  followers: async (s, c) => {
    const r = await api.getFollowers(s, c);
    return { items: r.followers, cursor: r.cursor };
  },
  follows: async (s, c) => {
    const r = await api.getFollows(s, c);
    return { items: r.follows, cursor: r.cursor };
  },
  likes: async (s, c) => {
    const r = await api.getLikes(s, c);
    return { items: r.likes.map((l) => l.actor), cursor: r.cursor };
  },
  reposts: async (s, c) => {
    const r = await api.getRepostedBy(s, c);
    return { items: r.repostedBy, cursor: r.cursor };
  },
  mutes: async (_, c) => {
    const r = await api.getMutes(c);
    return { items: r.mutes, cursor: r.cursor };
  },
  blocks: async (_, c) => {
    const r = await api.getBlocks(c);
    return { items: r.blocks, cursor: r.cursor };
  },
};

const EMPTY: Record<PeopleKind, string> = {
  followers: "No followers yet.",
  follows: "Not following anyone yet.",
  likes: "Nobody has liked this yet.",
  reposts: "Nobody has reposted this yet.",
  mutes: "You haven't muted any accounts.",
  blocks: "You haven't blocked any accounts.",
};

export function People(props: { kind: PeopleKind; subject: string }) {
  const pager = createPager<T.ProfileView>((cursor) => LOADERS[props.kind](props.subject, cursor), (a) => a.did);
  return (
    <PagedList pager={pager} testID={`people-${props.kind}`} keyOf={(a) => a.did} emptyText={EMPTY[props.kind]} onOpen={(a) => openProfile(a.did)}>
      {(a) => <ActorRow actor={a()} />}
    </PagedList>
  );
}

export function Quotes(props: { uri: string }) {
  const pager = createPager<T.PostView>(async (cursor) => {
    const r = await api.getQuotes(props.uri, cursor);
    return { items: r.posts, cursor: r.cursor };
  }, (p) => p.uri);
  return (
    <PagedList pager={pager} testID="quotes" keyOf={(p) => p.uri} emptyText="No quotes yet." onOpen={(p) => openThread(p.uri)} postOf={(p) => p}>
      {(p) => <FeedPost item={{ post: p() }} />}
    </PagedList>
  );
}

/** The user's saved posts (bookmarks), newest first. */
export function Saved() {
  const pager = createPager<T.PostView>(async (cursor) => {
    const r = await api.getBookmarks(cursor);
    return { items: r.bookmarks.map((b) => b.item).filter((i): i is T.PostView => "author" in i), cursor: r.cursor };
  }, (p) => p.uri);
  return (
    <PagedList pager={pager} testID="saved" keyOf={(p) => p.uri} emptyText="Nothing saved yet." onOpen={(p) => openThread(p.uri)} postOf={(p) => p}>
      {(p) => <FeedPost item={{ post: p() }} />}
    </PagedList>
  );
}
