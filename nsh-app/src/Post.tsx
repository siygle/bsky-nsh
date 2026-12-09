// A post: rich text, embeds and the action row. Used by feeds, threads and notifications.
import { Clipboard, Image, locale, openUrl, Text, token, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Haptics } from "nsh/mobile";
import { isMaterial, isOmarchy, pressCls, ripple } from "./look";
import * as api from "./api";
import { Avatar, displayName, Icon, type IconName } from "./ui";
import { interactionOf, openComposer, openProfile, openThread, postedAt, push, showToast, toggleBookmark, toggleLike, toggleRepost } from "./state";
import type * as T from "./types";

export function RichText(props: { text: string; facets?: T.Facet[]; class?: string; numberOfLines?: number }) {
  return (
    <Text class={props.class ?? "text-[15px] leading-snug text-foreground"} style={props.numberOfLines ? { numberOfLines: props.numberOfLines } : undefined}>
      <Each of={api.segments(props.text, props.facets)} key="index">
        {(seg) => {
          const f = seg().feature;
          if (!f) return <Text>{seg().text}</Text>;
          const onPress = () => {
            if (f.$type === "app.bsky.richtext.facet#mention") openProfile(f.did);
            else if (f.$type === "app.bsky.richtext.facet#link") openUrl(f.uri);
            else push({ name: "search", q: `#${f.tag}` });
          };
          return (
            <Text class="text-primary active:opacity-60" onPress={onPress}>
              {seg().text}
            </Text>
          );
        }}
      </Each>
    </Text>
  );
}

function Images(props: { images: T.ImageView[] }) {
  const one = () => props.images.length === 1;
  const ratio = (img: T.ImageView) =>
    img.aspectRatio ? Math.max(0.6, Math.min(2.5, img.aspectRatio.width / img.aspectRatio.height)) : 1.5;
  return (
    <View class="mt-2 flex-row flex-wrap gap-1 overflow-hidden rounded-(--radius-card)">
      <Each of={props.images} key="index">
        {(img) => (
          <Image
            src={img().thumb}
            accessibilityLabel={img().alt || "Image"}
            onPress={() => openUrl(img().fullsize)}
            class="bg-muted"
            style={{
              width: one() ? "100%" : "49.5%",
              aspectRatio: one() ? ratio(img()) : 1,
              objectFit: "cover",
            }}
          />
        )}
      </Each>
    </View>
  );
}

function External(props: { ext: { uri: string; title: string; description: string; thumb?: string } }) {
  const host = () => {
    try {
      return new URL(props.ext.uri).host.replace(/^www\./, "");
    } catch {
      return props.ext.uri;
    }
  };
  return (
    <View onPress={() => openUrl(props.ext.uri)} android={ripple()} class={`mt-2 overflow-hidden rounded-(--radius-card) border border-border ${pressCls()}`}>
      <If when={props.ext.thumb}>
        <Image src={props.ext.thumb!} class="bg-muted" style={{ width: "100%", aspectRatio: 1.91, objectFit: "cover" }} />
      </If>
      <View class="gap-0.5 p-3">
        <Text class="line-clamp-2 text-[15px] font-semibold text-foreground">
          {props.ext.title || props.ext.uri}
        </Text>
        <If when={props.ext.description}>
          <Text class="line-clamp-2 text-sm text-muted-foreground">
            {props.ext.description}
          </Text>
        </If>
        <Text class="mt-1 text-xs text-muted-foreground">{host()}</Text>
      </View>
    </View>
  );
}

function Quote(props: { rec: T.EmbedRecord }) {
  const r = () => props.rec;
  const isPost = () => r().$type === "app.bsky.embed.record#viewRecord";
  return (
    <If
      when={isPost()}
      else={
        <View class="mt-2 rounded-(--radius-card) border border-border p-3">
          <Text class="text-sm text-muted-foreground">
            {r().$type.endsWith("viewBlocked") ? "Blocked post" : r().$type.endsWith("viewNotFound") ? "Deleted post" : "Embedded content"}
          </Text>
        </View>
      }
    >
      {() => {
        const q = r() as Extract<T.EmbedRecord, { $type: "app.bsky.embed.record#viewRecord" }>;
        return (
          <View onPress={() => openThread(q.uri)} android={ripple()} class={`mt-2 gap-1 rounded-(--radius-card) border border-border p-3 ${pressCls()}`}>
            <View class="flex-row items-center gap-1.5">
              <Avatar src={q.author.avatar} size={18} />
              <Text class="line-clamp-1 shrink text-sm font-semibold text-foreground">
                {displayName(q.author)}
              </Text>
              <Text class="line-clamp-1 shrink text-sm text-muted-foreground">
                @{q.author.handle} · {api.ago(q.indexedAt)}
              </Text>
            </View>
            <RichText text={q.value.text} facets={q.value.facets} numberOfLines={6} class="text-sm leading-snug text-foreground" />
            <If when={q.embeds?.[0]?.$type === "app.bsky.embed.images#view"}>
              {() => <Images images={(q.embeds![0] as { images: T.ImageView[] }).images} />}
            </If>
          </View>
        );
      }}
    </If>
  );
}

export function Embed(props: { embed: T.EmbedView }) {
  const e = () => props.embed;
  switch (e().$type) {
    case "app.bsky.embed.images#view":
      return <Images images={(e() as { images: T.ImageView[] }).images} />;
    case "app.bsky.embed.external#view":
      return <External ext={(e() as Extract<T.EmbedView, { external: unknown }>).external} />;
    case "app.bsky.embed.record#view":
      return <Quote rec={(e() as Extract<T.EmbedView, { $type: "app.bsky.embed.record#view" }>).record} />;
    case "app.bsky.embed.recordWithMedia#view": {
      const rm = e() as Extract<T.EmbedView, { $type: "app.bsky.embed.recordWithMedia#view" }>;
      return (
        <View>
          <Embed embed={rm.media} />
          <Quote rec={rm.record.record} />
        </View>
      );
    }
    case "app.bsky.embed.video#view": {
      const v = e() as Extract<T.EmbedView, { $type: "app.bsky.embed.video#view" }>;
      return (
        <View class="mt-2 overflow-hidden rounded-(--radius-card) bg-black">
          <Image
            src={v.thumbnail ?? ""}
            accessibilityLabel={v.alt || "Video"}
            style={{ width: "100%", aspectRatio: v.aspectRatio ? v.aspectRatio.width / v.aspectRatio.height : 16 / 9, objectFit: "contain" }}
          />
          <View class="absolute inset-0 items-center justify-center">
            <View class="rounded-full bg-black/60 px-3 py-1.5">
              <Text class="text-sm font-semibold text-white">▶ Video</Text>
            </View>
          </View>
        </View>
      );
    }
    default:
      return null;
  }
}

function Action(props: { icon: IconName; label: string; count?: number; color?: string; onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hitSlop={6}
      android={ripple(true)}
      class={`flex-row items-center gap-1.5 rounded-(--radius-pill) px-1.5 py-1 ${isMaterial() ? "" : "hover:bg-muted active:bg-muted"}`}
    >
      <Icon name={props.icon} size={18} color={props.color ?? token("muted-foreground")} />
      <Text class="min-w-4 text-[13px]" style={{ color: props.color ?? token("muted-foreground") }}>
        {api.compact(props.count)}
      </Text>
    </View>
  );
}

/** The post's "…" menu, as the official app's: share and copy, translate, and delete for the author. */
export async function postMenu(p: T.PostView) {
  const mine = api.session()?.did === p.author.did;
  const { action } = await AlertDialog.show({
    title: "Post",
    presentation: "actionSheet",
    actions: [
      { label: "Copy link to post", id: "link" },
      ...(p.record.text ? [{ label: "Copy post text", id: "text" }, { label: "Translate", id: "translate" }] : []),
      { label: "Open in browser", id: "browser" },
      ...(mine ? [{ label: "Delete post", role: "destructive" as const, id: "delete" }] : []),
      { label: "Cancel", role: "cancel" as const, id: "cancel" },
    ],
  });
  switch (action) {
    case "link":
      await Clipboard.writeText(api.webUrl(p));
      return showToast("Copied to clipboard");
    case "text":
      await Clipboard.writeText(p.record.text);
      return showToast("Copied to clipboard");
    case "translate": {
      const to = locale().split("-")[0] || "en";
      return void openUrl(`https://translate.google.com/?sl=auto&tl=${to}&text=${encodeURIComponent(p.record.text)}`);
    }
    case "browser":
      return void openUrl(api.webUrl(p));
    case "delete": {
      const confirm = await AlertDialog.show({
        title: "Delete this post?",
        description: "If you remove this post, you won't be able to recover it.",
        actions: [
          { label: "Cancel", role: "cancel", id: "cancel" },
          { label: "Delete", role: "destructive", id: "delete" },
        ],
      });
      if (confirm.action !== "delete") return;
      try {
        await api.deleteRecord(p.uri);
        showToast("Post deleted");
        postedAt.set(Date.now());
      } catch (e) {
        showToast((e as Error).message);
      }
    }
  }
}

export function PostActions(props: { post: T.PostView }) {
  const i = () => interactionOf(props.post);
  return (
    <View class="mt-2 flex-row items-center justify-between pr-6">
      <Action icon="reply" label="Reply" count={props.post.replyCount} onPress={() => openComposer({ replyTo: props.post })} />
      <Action
        icon="repost"
        label={i().repost ? "Undo repost" : "Repost"}
        count={i().repostCount + (props.post.quoteCount ?? 0)}
        color={i().repost ? String(token("repost")) : undefined}
        onPress={() => toggleRepost(props.post)}
      />
      <Action
        icon={i().like ? "heartFill" : "heart"}
        label={i().like ? "Unlike" : "Like"}
        count={i().likeCount}
        color={i().like ? String(token("like")) : undefined}
        onPress={() => {
          if (!i().like) Haptics.impact("light");
          toggleLike(props.post);
        }}
      />
      <Action icon="pencil" label="Quote" onPress={() => openComposer({ quote: props.post })} />
      <Action
        icon={i().bookmarked ? "bookmarkFill" : "bookmark"}
        label={i().bookmarked ? "Remove from saved posts" : "Save post"}
        color={i().bookmarked ? String(token("primary")) : undefined}
        onPress={() => toggleBookmark(props.post)}
      />
      <Action icon="dots" label="More options" onPress={() => postMenu(props.post)} />
    </View>
  );
}

/** A post in a feed: avatar on the left, header, text, embed, actions. */
export function FeedPost(props: { item: T.FeedViewPost; showThreadLine?: boolean }) {
  const p = () => props.item.post;
  const reposter = () => (props.item.reason?.$type === "app.bsky.feed.defs#reasonRepost" ? props.item.reason.by : undefined);
  const replyParent = () => {
    const parent = props.item.reply?.parent as T.PostView | undefined;
    return parent && "author" in parent ? parent.author : undefined;
  };
  return (
    <View onPress={() => openThread(p().uri)} android={ripple()} class={`border-b border-border bg-background px-4 pb-2 pt-3 ${pressCls()}`}>
      <If when={props.item.reason?.$type === "app.bsky.feed.defs#reasonPin"}>
        <View class="mb-1 ml-10 flex-row items-center gap-1.5">
          <Text class="text-[13px] font-medium text-muted-foreground">📌 Pinned</Text>
        </View>
      </If>
      <If when={reposter()}>
        {(by) => (
          <View class="mb-1 ml-10 flex-row items-center gap-1.5">
            <Icon name="repost" size={13} color={token("muted-foreground")} />
            <Text class="line-clamp-1 text-[13px] font-medium text-muted-foreground">
              Reposted by {displayName(by())}
            </Text>
          </View>
        )}
      </If>
      <View class="flex-row gap-3">
        <Avatar src={p().author.avatar} onPress={() => openProfile(p().author.did)} />
        <View class="flex-1">
          <View class="flex-row items-center gap-1">
            <Text class="line-clamp-1 shrink text-[15px] font-bold text-foreground" onPress={() => openProfile(p().author.did)}>
              {displayName(p().author)}
            </Text>
            <Text class="line-clamp-1 shrink text-[15px] text-muted-foreground">
              @{p().author.handle}
            </Text>
            <Text class="text-[15px] text-muted-foreground">· {api.ago(p().indexedAt)}</Text>
          </View>
          <If when={replyParent()}>
            {(a) => (
              <Text class="line-clamp-1 mb-0.5 text-[13px] text-muted-foreground">
                ↳ Reply to {displayName(a())}
              </Text>
            )}
          </If>
          <If when={p().record.text}>
            <RichText text={p().record.text} facets={p().record.facets} />
          </If>
          <If when={p().embed}>{(e) => <Embed embed={e()} />}</If>
          <PostActions post={p()} />
        </View>
      </View>
    </View>
  );
}

/** The focused post of a thread: larger text, full timestamp and counts. */
export function HighlightedPost(props: { post: T.PostView }) {
  const p = () => props.post;
  const i = () => interactionOf(p());
  return (
    <View class="gap-2 border-b border-border px-4 pb-2 pt-3">
      <View class="flex-row items-center gap-3" onPress={() => openProfile(p().author.did)}>
        <Avatar src={p().author.avatar} />
        <View class="flex-1">
          <Text class="line-clamp-1 text-base font-bold text-foreground">
            {displayName(p().author)}
          </Text>
          <Text class="line-clamp-1 text-sm text-muted-foreground">
            @{p().author.handle}
          </Text>
        </View>
      </View>
      <RichText text={p().record.text} facets={p().record.facets} class="text-lg leading-snug text-foreground" />
      <If when={p().embed}>{(e) => <Embed embed={e()} />}</If>
      <Text class="text-sm text-muted-foreground">{new Date(p().record.createdAt).toLocaleString()}</Text>
      <View class="flex-row gap-4 border-y border-border py-2.5">
        <Text class="text-sm text-muted-foreground active:opacity-60" onPress={() => push({ name: "people", kind: "reposts", subject: p().uri })}>
          <Text class="font-bold text-foreground">{i().repostCount}</Text> reposts
        </Text>
        <Text class="text-sm text-muted-foreground active:opacity-60" onPress={() => push({ name: "quotes", uri: p().uri })}>
          <Text class="font-bold text-foreground">{p().quoteCount ?? 0}</Text> quotes
        </Text>
        <Text class="text-sm text-muted-foreground active:opacity-60" onPress={() => push({ name: "people", kind: "likes", subject: p().uri })}>
          <Text class="font-bold text-foreground">{i().likeCount}</Text> likes
        </Text>
      </View>
      <PostActions post={p()} />
    </View>
  );
}
