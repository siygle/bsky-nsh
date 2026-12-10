// Post cards after bsky-nsh's src/Post.tsx: avatar, name, handle, time, text, embeds, counts. Fake data, same look.
import { Image, Text, token, View, type ImageAsset } from "nsh";
import { Menu } from "nsh/base";
import { compact, timestampOf, type Author, type Embed, type Img, type Notif, type Post } from "./data";
import { isOmarchy, pressCls } from "./look";
import { deckMode, inter, openPost, openProfile, toggle } from "./state";
import { openComposer } from "./Composer";
import { Avatar, Icon, IconButton, Item, MENU_POPUP, type IconName } from "./ui";
import { MenuSeparator } from "nsh/base";

const mutedColor = () => String(token("muted-foreground"));

export function RichText(props: { text: string; class?: string }) {
  const parts = () => props.text.split(/(https?:\/\/\S+|@[\w.-]+\w|#\w+)/g).filter((p) => p !== "");
  return (
    <Text class={props.class ?? "text-[15px] leading-[21px] text-foreground"}>
      <Each of={parts()} key="index">
        {(p) => (/^(https?:\/\/|@|#)/.test(p()) ? <Text class="text-primary">{p()}</Text> : <Text>{p()}</Text>)}
      </Each>
    </Text>
  );
}

function Pictures(props: { images: Img[]; minRatio?: number }) {
  const n = () => props.images.length;
  const img = (i: number, style: Record<string, unknown>) => (
    <Image src={props.images[i].src} accessibilityLabel={props.images[i].alt} class="bg-muted" style={{ objectFit: "cover", ...style }} />
  );
  return (
    <View class="mt-2 overflow-hidden rounded-(--radius-card) border border-border">
      <If when={n() === 1}>{img(0, { width: "100%", aspectRatio: Math.max(props.minRatio ?? 1, Math.min(2, props.images[0].ratio)) })}</If>
      <If when={n() === 2}>
        <View class="flex-row gap-1">
          <View class="flex-1">{img(0, { width: "100%", aspectRatio: 0.9 })}</View>
          <View class="flex-1">{img(1, { width: "100%", aspectRatio: 0.9 })}</View>
        </View>
      </If>
      <If when={n() === 3}>
        <View class="flex-row gap-1">
          <View class="flex-1">{img(0, { width: "100%", aspectRatio: 0.5 })}</View>
          <View class="flex-1 gap-1">
            {img(1, { width: "100%", aspectRatio: 1 })}
            {img(2, { width: "100%", aspectRatio: 1 })}
          </View>
        </View>
      </If>
      <If when={n() >= 4}>
        <View class="gap-1">
          <View class="flex-row gap-1">
            <View class="flex-1">{img(0, { width: "100%", aspectRatio: 1.4 })}</View>
            <View class="flex-1">{img(1, { width: "100%", aspectRatio: 1.4 })}</View>
          </View>
          <View class="flex-row gap-1">
            <View class="flex-1">{img(2, { width: "100%", aspectRatio: 1.4 })}</View>
            <View class="flex-1">{img(3, { width: "100%", aspectRatio: 1.4 })}</View>
          </View>
        </View>
      </If>
    </View>
  );
}

function External(props: { title: string; desc: string; host: string; thumb: ImageAsset }) {
  return (
    <View class="mt-2 overflow-hidden rounded-(--radius-card) border border-border">
      <Image src={props.thumb} class="bg-muted" style={{ width: "100%", aspectRatio: 1.91, objectFit: "cover" }} />
      <View class="gap-0.5 p-3">
        <Text class="line-clamp-2 text-[15px] font-semibold text-foreground">{props.title}</Text>
        <Text class="line-clamp-2 text-sm text-muted-foreground">{props.desc}</Text>
        <Text class="mt-1 text-xs text-muted-foreground">{props.host}</Text>
      </View>
    </View>
  );
}

function Quote(props: { post: Post }) {
  const p = () => props.post;
  return (
    <View onPress={() => openPost(p().key)} class={`mt-2 gap-1 rounded-(--radius-card) border border-border p-3 ${pressCls()}`}>
      <View class="flex-row items-center gap-1.5">
        <Avatar src={p().author.avatar} size={18} />
        <Text class="line-clamp-1 shrink text-sm font-semibold text-foreground">{p().author.name}</Text>
        <Text class="line-clamp-1 shrink text-sm text-muted-foreground">@{p().author.handle} · {p().ago}</Text>
      </View>
      <RichText text={p().text} class="text-sm leading-snug text-foreground" />
    </View>
  );
}

export function EmbedView(props: { embed: Embed; wide?: boolean }) {
  const e = () => props.embed;
  return (
    <>
      <If when={e().k === "images"}>
        <Pictures images={(e() as Extract<Embed, { k: "images" }>).images} minRatio={props.wide ? 1.5 : 1} />
      </If>
      <If when={e().k === "external"}>
        <External {...(e() as Extract<Embed, { k: "external" }>)} />
      </If>
      <If when={e().k === "quote"}>
        <Quote post={(e() as Extract<Embed, { k: "quote" }>).post} />
      </If>
      <If when={e().k === "video"}>
        <View class="mt-2 items-center justify-center gap-1 rounded-(--radius-card) bg-black py-10">
          <Text class="text-sm font-semibold text-white">▶ Video</Text>
          <Text class="text-xs text-white/70">{(e() as Extract<Embed, { k: "video" }>).name}</Text>
        </View>
      </If>
    </>
  );
}

function Action(props: { icon: IconName; label: string; count?: number; color?: string; onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      class="flex-row items-center gap-1.5 rounded-(--radius-pill) px-1.5 py-1 hover:bg-muted active:bg-muted"
    >
      <Icon name={props.icon} size={17} color={props.color ?? mutedColor()} />
      <Text class="min-w-4 text-[13px]" style={{ color: props.color ?? mutedColor() }}>
        {compact(props.count ?? 0)}
      </Text>
    </View>
  );
}

function counts(p: Post) {
  const i = inter()[p.key];
  const liked = i ? i.liked : p.liked;
  const reposted = i ? i.reposted : false;
  return { liked, reposted, likes: p.likes + (liked && !p.liked ? 1 : !liked && p.liked ? -1 : 0), reposts: p.reposts + (reposted ? 1 : 0) };
}

export function PostActions(props: { post: Post; menu?: boolean; classic?: boolean }) {
  const c = () => counts(props.post);
  return (
    <View classList={{ "mt-2 pr-6": !!props.classic, "mt-1 pr-1": !props.classic }}
      class="flex-row items-center justify-between">
      <Action icon="reply" label="Reply" count={props.post.replies} onPress={() => (deckMode() ? openComposer({ replyTo: props.post }) : openPost(props.post.key))} />
      <Action
        icon="repost"
        label={c().reposted ? "Undo repost" : "Repost"}
        count={c().reposts}
        color={c().reposted ? String(token("repost")) : undefined}
        onPress={() => toggle(props.post.key, "reposted", false)}
      />
      <Action
        icon={c().liked ? "heartFill" : "heart"}
        label={c().liked ? "Unlike" : "Like"}
        count={c().likes}
        color={c().liked ? String(token("like")) : undefined}
        onPress={() => toggle(props.post.key, "liked", props.post.liked)}
      />
      <If when={props.classic}>
        <Action icon="pencil" label="Quote" onPress={() => openComposer({ quote: props.post })} />
        <Action icon="bookmark" label="Save post" onPress={() => {}} />
      </If>
      <If when={props.menu !== false}>
        <PostMenu post={props.post} />
      </If>
    </View>
  );
}

function PostMenu(props: { post: Post }) {
  return (
    <Menu
      placement="bottom"
      align="end"
      popupClass={MENU_POPUP}
      trigger={<IconButton icon="dots" label="More options" size={26} iconSize={15} />}
    >
      <Item icon="external" label="Open post" onSelect={() => openPost(props.post.key)} />
      <Item icon="columns" label="Open in new window" onSelect={() => openPost(props.post.key, true)} />
      <MenuSeparator class="my-1 h-px bg-border" />
      <Item icon="person" label={`Open @${props.post.author.handle}`} onSelect={() => openProfile(props.post.author)} />
    </Menu>
  );
}

function NameLine(props: { author: Author; ago: string; big?: boolean }) {
  return (
    <View class="flex-row items-center gap-1">
      <Text class="line-clamp-1 shrink text-[15px] font-bold text-foreground" onPress={() => openProfile(props.author)}>
        {props.author.name}
      </Text>
      <Text class="line-clamp-1 shrink-[2] text-[15px] text-muted-foreground">@{props.author.handle}</Text>
      <Text class="text-[15px] text-muted-foreground">· {props.ago}</Text>
    </View>
  );
}

/** A post in a column: avatar left, then name line, text, embed, counts. Pressing it opens the detail window. */
export function PostCard(props: { post: Post; testID?: string; classic?: boolean }) {
  const p = () => props.post;
  return (
    <View
      testID={props.testID}
      role="button"
      accessibilityLabel={`Post by ${p().author.name}`}
      onPress={() => openPost(p().key)}
      classList={{ "px-4 pb-2": !!props.classic, "px-3 pb-1.5": !props.classic }}
      class={`border-b border-border bg-background pt-3 ${pressCls()}`}
    >
      <If when={p().repostedBy}>
        {(by) => (
          <View classList={{ "ml-10": !!props.classic, "ml-[52px]": !props.classic }} class="mb-1 flex-row items-center gap-1.5">
            <Icon name="repost" size={13} color={mutedColor()} />
            <Text class="line-clamp-1 text-[13px] font-medium text-muted-foreground">Reposted by {by().name}</Text>
          </View>
        )}
      </If>
      <View class="flex-row gap-3">
        <Avatar src={p().author.avatar} size={props.classic ? 42 : 40} onPress={() => openProfile(p().author)} label={`${p().author.name}'s profile`} />
        <View class="min-w-0 flex-1">
          <NameLine author={p().author} ago={p().ago} />
          <If when={p().replyTo}>
            {(a) => <Text class="line-clamp-1 text-[13px] text-muted-foreground">↳ Replying to @{a().handle}</Text>}
          </If>
          <RichText text={p().text} />
          <If when={p().embed}>{(e) => <EmbedView embed={e()} />}</If>
          <PostActions post={p()} classic={props.classic} />
        </View>
      </View>
    </View>
  );
}

const VERB: Record<Notif["reason"], string> = {
  like: "liked your post",
  repost: "reposted your post",
  follow: "followed you",
  reply: "replied to you",
  mention: "mentioned you",
};
const ICON: Record<Notif["reason"], [IconName, string]> = {
  like: ["heartFill", "like"],
  repost: ["repost", "repost"],
  follow: ["personPlus", "primary"],
  reply: ["reply", "primary"],
  mention: ["reply", "primary"],
};

/** A notification: likes, reposts and follows group their people; replies and mentions show the post as a card. */
export function NotifCard(props: { notif: Notif }) {
  const n = () => props.notif;
  const isPost = () => n().reason === "reply" || n().reason === "mention";
  return (
    <If
      when={!isPost()}
      else={
        <View classList={{ "bg-accent/40": n().unread }}>
          <View class="ml-[52px] flex-row items-center gap-1.5 pt-2.5">
            <Icon name="reply" size={13} color={mutedColor()} />
            <Text class="text-[13px] font-medium text-muted-foreground">
              {n().authors[0].name} {VERB[n().reason]}
            </Text>
          </View>
          <PostCard post={n().post!} />
        </View>
      }
    >
      <View
        role="button"
        accessibilityLabel={`${n().authors[0].name} ${VERB[n().reason]}`}
        onPress={() => (n().post ? openPost(n().post!.key) : openProfile(n().authors[0]))}
        classList={{ "bg-accent/40": n().unread }}
        class={`flex-row gap-3 border-b border-border px-3 py-3 ${pressCls()}`}
      >
        <View class="w-10 items-end pt-1">
          <Icon name={ICON[n().reason][0]} size={26} color={String(token(ICON[n().reason][1] as "primary"))} />
        </View>
        <View class="min-w-0 flex-1 gap-1.5">
          <View class="flex-row gap-1">
            <Each of={n().authors.slice(0, 6)} key={(a) => a.n}>
              {(a) => <Avatar src={a().avatar} size={30} onPress={() => openProfile(a())} label={`${a().name}'s profile`} />}
            </Each>
            <If when={n().authors.length > 6}>
              <View class="h-[30px] items-center justify-center rounded-full bg-muted px-2">
                <Text class="text-xs text-muted-foreground">+{n().authors.length - 6}</Text>
              </View>
            </If>
          </View>
          <Text class="text-[15px] text-foreground">
            <Text class="font-bold">{n().authors[0].name}</Text>
            <If when={n().authors.length > 1}>
              <Text>{` and ${n().authors.length - 1} other${n().authors.length > 2 ? "s" : ""}`}</Text>
            </If>
            <Text>{` ${VERB[n().reason]}`}</Text>
            <Text class="text-muted-foreground">{` · ${n().ago}`}</Text>
          </Text>
          <If when={n().post}>
            {(p) => <Text class="line-clamp-2 text-sm text-muted-foreground">{p().text}</Text>}
          </If>
        </View>
      </View>
    </If>
  );
}

/** The focused post of a thread: bigger text, full timestamp, counts. */
export function FocusedPost(props: { post: Post }) {
  const p = () => props.post;
  const c = () => counts(p());
  return (
    <View class="gap-2.5 border-b border-border px-4 pb-1 pt-4">
      <View class="flex-row items-center gap-3">
        <Avatar id="focused-avatar" src={p().author.avatar} size={48} onPress={() => openProfile(p().author)} label={`${p().author.name}'s profile`} />
        <View class="min-w-0 flex-1">
          <Text class="line-clamp-1 text-base font-bold text-foreground" onPress={() => openProfile(p().author)}>
            {p().author.name}
          </Text>
          <Text class="line-clamp-1 text-[15px] text-muted-foreground">@{p().author.handle}</Text>
        </View>
      </View>
      <RichText text={p().text} class="text-xl leading-[28px] text-foreground" />
      <If when={p().embed}>{(e) => <EmbedView embed={e()} wide />}</If>
      <Text class="text-sm text-muted-foreground">{timestampOf(p())}</Text>
      <View class="flex-row gap-5 border-y border-border py-3">
        <Text class="text-sm text-muted-foreground">
          <Text class="font-bold text-foreground">{c().reposts}</Text> reposts
        </Text>
        <Text class="text-sm text-muted-foreground">
          <Text class="font-bold text-foreground">{p().quotes}</Text> quotes
        </Text>
        <Text class="text-sm text-muted-foreground">
          <Text class="font-bold text-foreground">{c().likes}</Text> likes
        </Text>
      </View>
      <PostActions post={p()} menu={false} />
    </View>
  );
}

