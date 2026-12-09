import { Image, resource, signal, Text, View } from "nsh";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost, RichText } from "../Post";
import { push, showToast } from "../state";
import { Avatar, displayName, ErrorText, PrimaryButton, Spinner } from "../ui";
import type * as T from "../types";

type ProfileTab = "posts" | "replies" | "media" | "likes";
const TAB_LABELS: Record<ProfileTab, string> = { posts: "Posts", replies: "Replies", media: "Media", likes: "Likes" };
const FILTERS: Record<Exclude<ProfileTab, "likes">, string> = {
  posts: "posts_and_author_threads",
  replies: "posts_with_replies",
  media: "posts_with_media",
};

function ProfileHeader(props: { profile: T.ProfileDetailed; tab: () => ProfileTab; setTab: (t: ProfileTab) => void }) {
  const p = () => props.profile;
  const following = signal<string | undefined>(p().viewer?.following);
  const isMe = () => api.session()?.did === p().did;
  const tabs = (): ProfileTab[] => (isMe() ? ["posts", "replies", "media", "likes"] : ["posts", "replies", "media"]);

  const toggleFollow = async () => {
    if (!api.session()) return showToast("Sign in to follow");
    const cur = following();
    try {
      if (cur) {
        following.set(undefined);
        await api.deleteRecord(cur);
      } else {
        following.set("pending");
        following.set((await api.follow(p().did)).uri);
      }
    } catch (e) {
      following.set(cur);
      showToast((e as Error).message);
    }
  };

  return (
    <View class="bg-background">
      <If when={p().banner} else={<View class="h-32 bg-primary/30" />}>
        <Image src={p().banner!} class="bg-muted" style={{ width: "100%", height: 128, objectFit: "cover" }} />
      </If>
      <View class="px-4">
        <View class="-mt-10 flex-row items-end justify-between">
          <View class="rounded-full border-4 border-background">
            <Avatar src={p().avatar} size={84} />
          </View>
          <If
            when={isMe()}
            else={
              <PrimaryButton
                small
                variant={following() ? "secondary" : "primary"}
                label={following() ? "Following" : "+ Follow"}
                onPress={toggleFollow}
              />
            }
          >
            <PrimaryButton small variant="secondary" label="Settings" onPress={() => push({ name: "settings" })} />
          </If>
        </View>
        <Text class="mt-2 text-[26px] font-bold text-foreground">
          {displayName(p())}
        </Text>
        <View class="flex-row items-center gap-2">
          <If when={p().viewer?.followedBy}>
            <View class="rounded bg-muted px-1.5 py-0.5">
              <Text class="text-xs text-muted-foreground">Follows you</Text>
            </View>
          </If>
          <Text class="text-[15px] text-muted-foreground">
            @{p().handle}
          </Text>
        </View>
        <View class="mt-2 flex-row gap-3">
          <Text class="text-sm text-muted-foreground">
            <Text class="font-bold text-foreground">{api.compact(p().followersCount) || "0"}</Text> followers
          </Text>
          <Text class="text-sm text-muted-foreground">
            <Text class="font-bold text-foreground">{api.compact(p().followsCount) || "0"}</Text> following
          </Text>
          <Text class="text-sm text-muted-foreground">
            <Text class="font-bold text-foreground">{api.compact(p().postsCount) || "0"}</Text> posts
          </Text>
        </View>
        <If when={p().description}>
          <View class="mt-2">
            <RichText text={p().description!} class="text-[15px] leading-snug text-foreground" />
          </View>
        </If>
      </View>
      <View class="mt-3 flex-row border-b border-border">
        <Each of={tabs()}>
          {(t) => (
            <View role="tab" accessibilityState={{ selected: props.tab() === t() }} onPress={() => props.setTab(t())} class="flex-1 items-center pt-3 active:bg-muted">
              <Text
                classList={{ "text-foreground": props.tab() === t(), "text-muted-foreground": props.tab() !== t() }}
                class="pb-2.5 text-[15px] font-semibold"
              >
                {TAB_LABELS[t()]}
              </Text>
              <View class="h-[3px] w-10 rounded-full" classList={{ "bg-primary": props.tab() === t() }} />
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}

function ProfileFeed(props: { profile: T.ProfileDetailed }) {
  const tab = signal<ProfileTab>("posts");
  const pager = createPager<T.FeedViewPost>(
    async (cursor) => {
      const page =
        tab() === "likes"
          ? await api.getActorLikes(props.profile.did, cursor)
          : await api.getAuthorFeed(props.profile.did, FILTERS[tab() as Exclude<ProfileTab, "likes">], cursor);
      return { items: page.feed, cursor: page.cursor };
    },
    (i) => i.post.uri + (i.reason?.by?.did ?? ""),
  );
  return (
    <PagedList
      pager={pager}
      testID="profile-feed"
      keyOf={(i) => i.post.uri + (i.reason?.by?.did ?? "")}
      emptyText="No posts yet."
      header={
        <ProfileHeader
          profile={props.profile}
          tab={tab}
          setTab={(t) => {
            tab.set(t);
            pager.reload();
          }}
        />
      }
    >
      {(item) => <FeedPost item={item()} />}
    </PagedList>
  );
}

export function Profile(props: { actor: string }) {
  const profile = resource(() => props.actor, (actor) => api.getProfile(actor));
  return (
    <View class="flex-1 bg-background">
      <If when={profile.error()}>{() => <ErrorText error={profile.error()} onRetry={() => profile.refetch()} />}</If>
      <If when={profile()} else={<If when={!profile.error()}><Spinner /></If>}>
        {(p) => <ProfileFeed profile={p()} />}
      </If>
    </View>
  );
}
