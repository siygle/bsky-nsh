// The detail pop-up: a thread view (focused post, replies) or a profile (banner, avatar, bio, stats, posts),
// in its own native window with a Back / Close toolbar; or the same content in a panel when the host has no windows.
import { Image, keymap, platform, Scroll, Text, token, View, windowSize } from "nsh";
import { NavPage, NavStack } from "nsh/base";
import { currentWindow, Window } from "nsh/desktop";
import { AUTHORS, compact, itemsOf, postByKey, repliesOf } from "./data";
import { isOmarchy } from "./look";
import { FocusedPost, PostCard, RichText } from "./Post";
import { detail, extraWindows, lastOpen, newWindowPerClick, panel, SHARED_DETAIL, stackOf, type DetailRoute } from "./state";
import { Avatar, Icon, IconButton } from "./ui";

let extraCount = 0;

detail.open = (route, forceNew = false) => {
  if (forceNew || newWindowPerClick()) {
    const id = `detail-${++extraCount}`;
    stackOf(id).setRoutes([route]);
    if (tryOpen(id, route)) extraWindows.update((w) => [...w, id]);
    else panel.set({ stackId: id });
    return;
  }
  const existing = Window.get(SHARED_DETAIL);
  const stack = stackOf(SHARED_DETAIL);
  if (existing) stack.push(route);
  else stack.setRoutes([route]);
  if (tryOpen(SHARED_DETAIL, route)) {
    existing?.focus();
  } else {
    panel.set({ stackId: SHARED_DETAIL });
  }
};

function titleOf(route: DetailRoute) {
  return route.kind === "profile" ? AUTHORS[route.author].name : `${postByKey(route.key).author.name}'s post`;
}

function tryOpen(id: string, route: DetailRoute): boolean {
  try {
    Window.open(() => <DetailWindowContent windowId={id} />, {
      id,
      title: titleOf(route),
      defaultSize: { width: 560, height: 780 },
      minSize: { width: 420, height: 480 },
      defaultPosition: "parentCenter",
      restoreBounds: id === SHARED_DETAIL,
    });
    lastOpen.set(`window "${id}"`);
    return true;
  } catch (e) {
    lastOpen.set(`panel (${(e as { code?: string }).code ?? (e as Error).message})`);
    return false;
  }
}

export function DetailWindowContent(props: { windowId: string }) {
  const stack = stackOf(props.windowId);
  const inPanel = () => panel()?.stackId === props.windowId;
  // A window's own ref; the panel has none.
  const win = inPanel() ? undefined : currentWindow();
  const close = () => {
    if (inPanel()) panel.set(null);
    else {
      extraWindows.update((w) => w.filter((x) => x !== props.windowId));
      win?.close();
    }
    focusMain();
  };
  const back = () => (stack.routes().length > 1 ? stack.pop() : close());
  // Hotkeys of this detail window (or panel): Esc / Cmd+W (Ctrl+W) close it; Backspace, Alt+← and, on macOS, Cmd+[ go back.
  const focusMain = () => {
    try {
      Window.get("main")?.focus();
    } catch {
      /* no windows */
    }
  };
  keymap.bind(
    {
      escape: () => close(),
      "mod+w": () => close(),
      backspace: () => back(),
      "alt+left": () => back(),
      ...(platform.os === "macos" ? { "mod+[": () => back() } : {}),
    },
    { when: "notEditing" },
  );
  const top = () => stack.routes()[stack.routes().length - 1];
  const title = () => (top() ? (top().kind === "profile" ? "Profile" : "Post") : "");
  const sub = () => (top() ? (top().kind === "profile" ? `@${AUTHORS[(top() as { author: number }).author].handle}` : `@${postByKey((top() as { key: string }).key).author.handle}`) : "");
  return (
    <View class="flex-1 bg-background" testID={`detail-${props.windowId}`}>
      <View class="h-12 flex-row items-center gap-1 border-b border-border bg-background px-2">
        <IconButton icon="arrowLeft" label="Back" id="detail-back" size={32} iconSize={18} onPress={back} tint={String(token("foreground"))} />
        <View class="min-w-0 flex-1 px-1">
          <Text class="line-clamp-1 text-[15px] font-bold leading-tight text-foreground">{title()}</Text>
          <Text class="line-clamp-1 text-xs leading-tight text-muted-foreground">
            {sub()}{stack.routes().length > 1 ? ` · ${stack.routes().length} pages` : ""}
          </Text>
        </View>
        <IconButton icon="close" label="Close" id="detail-close" size={32} iconSize={18} onPress={close} tint={String(token("foreground"))} />
      </View>
      <NavStack state={stack} class="flex-1">
        {(route) => (
          <NavPage class="flex-1">
            <If when={route.kind === "post"} else={<ProfilePage author={(route as { author: number }).author} />}>
              <ThreadPage postKey={(route as { key: string }).key} />
            </If>
          </NavPage>
        )}
      </NavStack>
    </View>
  );
}

export function ThreadPage(props: { postKey: string }) {
  const post = () => postByKey(props.postKey);
  const replies = () => repliesOf(props.postKey);
  return (
    <Scroll class="flex-1 bg-background" testID="thread">
      <If when={post().replyTo}>
        {(a) => (
          <View class="border-b border-border px-4 pb-3 pt-3">
            <Text class="mb-1 text-[13px] text-muted-foreground">Replying to @{a().handle}</Text>
            <View class="flex-row gap-3">
              <Avatar src={a().avatar} size={32} />
              <View class="flex-1">
                <Text class="text-[15px] font-bold text-foreground">{a().name}</Text>
                <RichText text="…the original post this one is a reply to, abbreviated in the thread header." class="text-[15px] leading-[21px] text-muted-foreground" />
              </View>
            </View>
          </View>
        )}
      </If>
      <FocusedPost post={post()} />
      <Each of={replies()} key={(r) => r.key}>{(r) => <PostCard post={r()} />}</Each>
      <View class="items-center p-6">
        <Text class="text-sm text-muted-foreground">{replies().length} replies · end of thread</Text>
      </View>
    </Scroll>
  );
}

export function ProfilePage(props: { author: number }) {
  const a = () => AUTHORS[props.author];
  const posts = () => itemsOf(`profile-${props.author}`, "profile", a(), 14);
  return (
    <Scroll class="flex-1 bg-background" testID="profile">
      <View class="bg-background">
        <Image src={a().banner} class="bg-muted" style={{ width: "100%", height: 132, objectFit: "cover" }} />
        <View class="px-4">
          <View class="-mt-10 flex-row items-end justify-between">
            <View class={`border-4 border-background ${isOmarchy() ? "rounded-(--radius)" : "rounded-full"}`}>
              <Avatar src={a().avatar} size={84} />
            </View>
            <View class="flex-row items-center gap-2 pb-1">
              <IconButton icon="dots" label="More options" size={34} iconSize={18} />
              <View role="button" accessibilityLabel="Follow" class="rounded-(--radius-pill) bg-primary px-4 py-1.5 hover:bg-primary/90">
                <Text class="text-sm font-semibold text-primary-foreground">+ Follow</Text>
              </View>
            </View>
          </View>
          <Text class="mt-2 text-[26px] font-bold leading-tight text-foreground">{a().name}</Text>
          <Text class="text-[15px] text-muted-foreground">@{a().handle}</Text>
          <View class="mt-2 flex-row gap-4">
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().followers)}</Text> followers</Text>
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().following)}</Text> following</Text>
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().posts)}</Text> posts</Text>
          </View>
          <View class="mt-2 pb-3">
            <RichText text={a().bio} />
          </View>
        </View>
        <View class="flex-row border-b border-border">
          <Each of={["Posts", "Replies", "Media", "Likes"]}>
            {(t, i) => (
              <View class="flex-1 items-center pt-3">
                <Text classList={{ "text-foreground": i() === 0, "text-muted-foreground": i() !== 0 }} class="pb-2.5 text-[15px] font-semibold">{t()}</Text>
                <View classList={{ "bg-primary": i() === 0 }} class="h-[3px] w-14 rounded-full" />
              </View>
            )}
          </Each>
        </View>
      </View>
      <Each of={posts()} key={(i) => (i.kind === "post" ? i.post.key : i.notif.key)}>
        {(i) => (i().kind === "post" ? <PostCard post={(i() as { post: Parameters<typeof PostCard>[0]["post"] }).post} /> : null)}
      </Each>
      <View class="h-10" />
    </Scroll>
  );
}

/** The fallback: the same content docked at the right of the main window, over a narrow one. */
export function FallbackPanel() {
  const wide = () => windowSize().width >= 760;
  return (
    <If when={panel()}>
      {(p) => (
        <View
          class="h-full border-l border-border bg-background"
          style={wide() ? { width: 520 } : { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          testID="fallback-panel"
        >
          <DetailWindowContent windowId={p().stackId} />
        </View>
      )}
    </If>
  );
}
