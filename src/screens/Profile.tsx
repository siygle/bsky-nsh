import { Clipboard, Image, resource, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import * as api from "../api";
import { createPager, PagedList } from "../Feed";
import { FeedPost, RichText } from "../Post";
import { openList, openThread, profileSavedAt, push, showToast } from "../state";
import { ListRow } from "./Lists";
import { isOmarchy, pressCls } from "../look";
import { Avatar, displayName, ErrorText, Icon, PrimaryButton, Spinner, TabStrip } from "../ui";
import type * as T from "../types";

type ProfileTab = "posts" | "replies" | "media" | "likes" | "lists";
const TAB_LABELS: Record<ProfileTab, string> = { posts: "Posts", replies: "Replies", media: "Media", likes: "Likes", lists: "Lists" };
const FILTERS: Record<Exclude<ProfileTab, "likes" | "lists">, string> = {
  posts: "posts_and_author_threads",
  replies: "posts_with_replies",
  media: "posts_with_media",
};

function ProfileHeader(props: { profile: T.ProfileDetailed; tab: () => ProfileTab; setTab: (t: ProfileTab) => void }) {
  const p = () => props.profile;
  const following = signal<string | undefined>(p().viewer?.following);
  const isMe = () => api.session()?.did === p().did;
  const tabs = (): ProfileTab[] => (isMe() ? ["posts", "replies", "media", "likes", "lists"] : ["posts", "replies", "media", "lists"]);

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

  const muted = signal(!!p().viewer?.muted);
  const blocking = signal<string | undefined>(p().viewer?.blocking);

  const menu = async () => {
    const { action } = await AlertDialog.show({
      title: `@${p().handle}`,
      presentation: "actionSheet",
      actions: [
        { label: "Copy link to profile", id: "link" },
        ...(api.session()
          ? [
              { label: muted() ? "Unmute account" : "Mute account", id: "mute" },
              blocking()
                ? { label: "Unblock account", id: "unblock" }
                : { label: "Block account", role: "destructive" as const, id: "block" },
            ]
          : []),
        { label: "Cancel", role: "cancel" as const, id: "cancel" },
      ],
    });
    try {
      if (action === "link") {
        await Clipboard.writeText(`https://bsky.app/profile/${p().handle}`);
        showToast("Copied to clipboard");
      } else if (action === "mute") {
        const was = muted();
        muted.set(!was);
        await (was ? api.unmute(p().did) : api.mute(p().did));
        showToast(was ? "Account unmuted" : "Account muted");
      } else if (action === "block") {
        const { action: ok } = await AlertDialog.show({
          title: "Block account?",
          description: "Blocked accounts cannot reply in your threads, mention you, or otherwise interact with you.",
          actions: [
            { label: "Cancel", role: "cancel", id: "cancel" },
            { label: "Block", role: "destructive", id: "block" },
          ],
        });
        if (ok !== "block") return;
        blocking.set((await api.block(p().did)).uri);
        showToast("Account blocked");
      } else if (action === "unblock") {
        const uri = blocking()!;
        blocking.set(undefined);
        await api.deleteRecord(uri);
        showToast("Account unblocked");
      }
    } catch (e) {
      muted.set(!!p().viewer?.muted);
      blocking.set(p().viewer?.blocking);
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
          <View class={`border-4 border-background ${isOmarchy() ? "rounded-(--radius)" : "rounded-full"}`}>
            <Avatar src={p().avatar} size={84} />
          </View>
          <If
            when={isMe()}
            else={
              <View class="flex-row items-center gap-2">
                <If when={!blocking()}>
                  <PrimaryButton
                    small
                    variant={following() ? "secondary" : "primary"}
                    label={following() ? "Following" : "+ Follow"}
                    onPress={toggleFollow}
                  />
                </If>
                <View role="button" accessibilityLabel="More options" onPress={menu} class={`rounded-(--radius-pill) border border-border p-1.5 ${pressCls()}`}>
                  <Icon name="dots" size={18} />
                </View>
              </View>
            }
          >
            <View class="flex-row items-center gap-2">
              <PrimaryButton
                small
                variant="secondary"
                label="Edit profile"
                onPress={() => push({ name: "editProfile", displayName: p().displayName ?? "", description: p().description ?? "" })}
              />
              <PrimaryButton small variant="secondary" label="Settings" onPress={() => push({ name: "settings" })} />
            </View>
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
          <If when={muted() || blocking()}>
            <View class="rounded bg-muted px-1.5 py-0.5">
              <Text class="text-xs text-muted-foreground">{blocking() ? "Blocked" : "Muted"}</Text>
            </View>
          </If>
        </View>
        <View class="mt-2 flex-row gap-3">
          <Text class="text-sm text-muted-foreground active:opacity-60" onPress={() => push({ name: "people", kind: "followers", subject: p().did })}>
            <Text class="font-bold text-foreground">{api.compact(p().followersCount) || "0"}</Text> followers
          </Text>
          <Text class="text-sm text-muted-foreground active:opacity-60" onPress={() => push({ name: "people", kind: "follows", subject: p().did })}>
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
      <View class="mt-3">
        <TabStrip tabs={tabs()} value={props.tab()} label={(t) => TAB_LABELS[t]} onChange={props.setTab} />
      </View>
    </View>
  );
}

/** A profile's list: posts, or (the Lists tab) the account's lists. */
type ProfileItem = T.FeedViewPost | T.ListView;
const isList = (i: ProfileItem): i is T.ListView => "purpose" in i;

/** The pinned copy of a post is an item of its own: the feed lists the post again in its place. */
const itemKey = (i: ProfileItem) => (isList(i) ? i.uri : i.post.uri + (i.reason?.by?.did ?? "") + (isPin(i) ? ":pin" : ""));
const isPin = (i: T.FeedViewPost) => i.reason?.$type === "app.bsky.feed.defs#reasonPin";

function ProfileFeed(props: { profile: T.ProfileDetailed }) {
  const tab = signal<ProfileTab>("posts");
  const pager = createPager<ProfileItem>(
    async (cursor) => {
      if (tab() === "lists") {
        const r = await api.getActorLists(props.profile.did, cursor);
        return { items: r.lists, cursor: r.cursor };
      }
      const page =
        tab() === "likes"
          ? await api.getActorLikes(props.profile.did, cursor)
          : await api.getAuthorFeed(props.profile.did, FILTERS[tab() as keyof typeof FILTERS], cursor, tab() === "posts");
      return { items: page.feed, cursor: page.cursor };
    },
    itemKey,
  );
  return (
    <PagedList
      pager={pager}
      testID="profile-feed"
      keyOf={itemKey}
      emptyText={tab() === "lists" ? "No lists yet." : "No posts yet."}
      onOpen={(i) => (isList(i) ? openList(i.uri) : openThread(i.post.uri))}
      postOf={(i) => (isList(i) ? undefined : i.post)}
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
      {(item) => (isList(item()) ? <ListRow list={item() as T.ListView} /> : <FeedPost item={item() as T.FeedViewPost} />)}
    </PagedList>
  );
}

export function Profile(props: { actor: string }) {
  const profile = resource(() => `${props.actor}|${profileSavedAt()}`, (key) => api.getProfile(key.split("|")[0]));
  return (
    <View class="flex-1 bg-background">
      <If when={profile.error()}>{() => <ErrorText error={profile.error()} onRetry={() => profile.refetch()} />}</If>
      <If when={profile()} else={<If when={!profile.error()}><Spinner /></If>}>
        {(p) => <ProfileFeed profile={p()} />}
      </If>
    </View>
  );
}
