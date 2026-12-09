// Lists of accounts: an account's followers and follows.
import * as api from "../api";
import { createPager, PagedList, type Page } from "../Feed";
import { openProfile, type PeopleKind } from "../state";
import { ActorRow } from "./Search";
import type * as T from "../types";

export const PEOPLE_TITLES: Record<PeopleKind, string> = {
  followers: "Followers",
  follows: "Following",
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
};

const EMPTY: Record<PeopleKind, string> = {
  followers: "No followers yet.",
  follows: "Not following anyone yet.",
};

export function People(props: { kind: PeopleKind; subject: string }) {
  const pager = createPager<T.ProfileView>((cursor) => LOADERS[props.kind](props.subject, cursor), (a) => a.did);
  return (
    <PagedList pager={pager} testID={`people-${props.kind}`} keyOf={(a) => a.did} emptyText={EMPTY[props.kind]} onOpen={(a) => openProfile(a.did)}>
      {(a) => <ActorRow actor={a()} />}
    </PagedList>
  );
}
