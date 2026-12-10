import { signal, Text, token, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost } from "../Post";
import { openProfile, openThread, unread } from "../state";
import { pressCls, ripple } from "../look";
import { Avatar, displayName, Icon, type IconName } from "../ui";
import type * as T from "../types";

/** Likes, reposts and follows of the same subject group together, as in the official app. */
interface Group {
  key: string;
  reason: string;
  authors: T.ProfileView[];
  subject?: string;
  item: T.Notification;
  isRead: boolean;
}

function group(ns: T.Notification[]): Group[] {
  const out: Group[] = [];
  for (const n of ns) {
    const groupable = n.reason === "like" || n.reason === "repost" || n.reason === "follow";
    const prev = out[out.length - 1];
    if (groupable && prev && prev.reason === n.reason && prev.subject === n.reasonSubject) {
      if (!prev.authors.some((a) => a.did === n.author.did)) prev.authors.push(n.author);
      prev.isRead &&= n.isRead;
      continue;
    }
    out.push({ key: n.uri, reason: n.reason, authors: [n.author], subject: n.reasonSubject, item: n, isRead: n.isRead });
  }
  return out;
}

const VERBS: Record<string, string> = {
  like: "liked your post",
  repost: "reposted your post",
  follow: "followed you",
  "starterpack-joined": "signed up with your starter pack",
};
const ICONS: Record<string, [IconName, string]> = {
  like: ["heartFill", "like"],
  repost: ["repost", "repost"],
  follow: ["personPlus", "primary"],
};

function GroupRow(props: { g: Group; subjects: () => Record<string, T.PostView> }) {
  const g = () => props.g;
  const first = () => g().authors[0];
  const others = () => g().authors.length - 1;
  const subjectPost = () => (g().subject ? props.subjects()[g().subject!] : undefined);
  const onPress = () => (g().subject ? openThread(g().subject!) : openProfile(first().did));
  return (
    <View onPress={onPress} classList={{ "bg-accent/40": !g().isRead }} android={ripple()} class={`flex-row gap-3 border-b border-border px-4 py-3 ${pressCls()}`}>
      <View class="w-[42px] items-end pt-1">
        <Icon name={ICONS[g().reason]?.[0] ?? "bell"} size={26} color={token((ICONS[g().reason]?.[1] ?? "primary") as "primary")} />
      </View>
      <View class="flex-1 gap-1.5">
        <View class="flex-row gap-1">
          <Each of={g().authors.slice(0, 6)} key={(a) => a.did}>
            {(a) => <Avatar src={a().avatar} size={32} onPress={() => openProfile(a().did)} />}
          </Each>
        </View>
        <Text class="text-[15px] leading-snug text-foreground">
          <Text class="font-bold">{displayName(first())}</Text>
          <If when={others() > 0}>
            <Text> and {others()} {others() === 1 ? "other" : "others"}</Text>
          </If>
          <Text> {VERBS[g().reason] ?? g().reason}</Text>
          <Text class="text-muted-foreground"> · {api.ago(g().item.indexedAt)}</Text>
        </Text>
        <If when={subjectPost()}>
          {(p) => (
            <Text class="line-clamp-3 text-[15px] text-muted-foreground">
              {p().record.text}
            </Text>
          )}
        </If>
      </View>
    </View>
  );
}

export function Notifications() {
  // Posts that likes and reposts point at, to show their text; reply/mention/quote rows load as posts.
  const subjects = signal<Record<string, T.PostView>>({});
  const posts = signal<Record<string, T.PostView>>({});

  const pager = createPager<Group>(
    async (cursor) => {
      const page = await api.listNotifications(cursor);
      const groups = group(page.notifications);
      const need = [
        ...new Set(
          groups.flatMap((g) =>
            g.reason === "reply" || g.reason === "mention" || g.reason === "quote" ? [g.item.uri] : g.subject?.includes("app.bsky.feed.post") ? [g.subject] : [],
          ),
        ),
      ];
      for (let i = 0; i < need.length; i += 25) {
        const { posts: got } = await api.getPosts(need.slice(i, i + 25));
        const map = Object.fromEntries(got.map((p) => [p.uri, p]));
        subjects.update((s) => ({ ...s, ...map }));
        posts.update((s) => ({ ...s, ...map }));
      }
      if (!cursor) api.updateSeen().then(() => unread.set(0)).catch(() => {});
      return { items: groups, cursor: page.cursor };
    },
    (g) => g.key,
  );

  return (
    <PagedList
      pager={pager}
      testID="notifications"
      keyOf={(g) => g.key}
      emptyText="No notifications yet."
      onOpen={(g) => (g.subject ? openThread(g.subject) : g.reason === "follow" ? openProfile(g.authors[0].did) : openThread(g.item.uri))}
      postOf={(g) => posts()[g.item.uri]}
    >
      {(g) =>
        g().reason === "reply" || g().reason === "mention" || g().reason === "quote" ? (
          <If when={posts()[g().item.uri]} else={<GroupRow g={g()} subjects={subjects} />}>
            {(p) => (
              <View classList={{ "bg-accent/40": !g().isRead }}>
                <FeedPost item={{ post: p() }} />
              </View>
            )}
          </If>
        ) : (
          <GroupRow g={g()} subjects={subjects} />
        )
      }
    </PagedList>
  );
}

