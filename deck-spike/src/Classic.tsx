// The classic single-column shell: a copy of bsky-nsh's App.tsx shell (the layout of the official Bluesky web app):
// left sidebar (logo, Home, Explore, Notifications, Profile, New Post), a centered 680pt column with the page header,
// Home's feed tabs, post cards. Under 800pt the sidebar becomes a bottom tab strip and a floating New Post button.
// In the real implementation this mode is simply the existing bsky-nsh app, unchanged.
import { Image, List, platform, signal, Text, View, windowSize, type JSX } from "nsh";

import { createNavStack, Input, NavPage, NavStack } from "nsh/base";
import { logo } from "./assets";
import { AUTHORS, compact, itemsOf, ME, type Author, type Item } from "./data";
import { ThreadPage } from "./Detail";
import { isMaterial, isOmarchy, pressCls } from "./look";
import { NotifCard, PostCard, RichText } from "./Post";
import { openComposer } from "./Composer";
import { classicNav, homeColumnRows, DESKTOP_OS, layoutPref, narrow, openProfile, type DetailRoute } from "./state";
import { Avatar, Icon, type IconName } from "./ui";

const mobile = platform.os === "ios" || platform.os === "android";
const wide = () => !mobile && windowSize().width >= 800;
/** Omarchy keeps its navigation on screen at every width: labels when wide, an icon rail when tiled narrow. */
const showRail = () => isOmarchy() || wide();
const railLabels = () => wide();

type Tab = "home" | "search" | "notifications" | "profile";
type ClassicRoute = { name: "root" | "settings" | "post" | "profile"; key?: string; author?: number };
const TABS: Tab[] = ["home", "search", "notifications", "profile"];
const TAB_META: Record<Tab, { label: string; icon: IconName; active: IconName }> = {
  home: { label: "Home", icon: "home", active: "homeFill" },
  search: { label: "Explore", icon: "search", active: "searchFill" },
  notifications: { label: "Notifications", icon: "bell", active: "bellFill" },
  profile: { label: "Profile", icon: "person", active: "personFill" },
};

const tab = signal<Tab>("home");
const stacks: Record<Tab, ReturnType<typeof createNavStack<ClassicRoute>>> = {
  home: createNavStack<ClassicRoute>([{ name: "root" }]),
  search: createNavStack<ClassicRoute>([{ name: "root" }]),
  notifications: createNavStack<ClassicRoute>([{ name: "root" }]),
  profile: createNavStack<ClassicRoute>([{ name: "root" }]),
};

function selectTab(t: Tab) {
  if (tab() === t) stacks[t].popToRoot();
  tab.set(t);
}
function push(route: ClassicRoute) {
  stacks[tab()].push(route);
}
const pop = () => {
  if (stacks[tab()].routes().length > 1) stacks[tab()].pop();
};

classicNav.open = (route) =>
  push(route.kind === "post" ? { name: "post", key: route.key } : { name: "profile", author: route.author });

function titleOf(t: Tab, r: ClassicRoute) {
  switch (r.name) {
    case "root":
      return TAB_META[t].label;
    case "settings":
      return "Settings";
    case "profile":
      return "Profile";
    case "post":
      return "Post";
  }
}

const canDeck = () => DESKTOP_OS() && !narrow();

// ---------------- sidebar (bsky-nsh App.tsx) ----------------
function NavRow(props: { icon: IconName; activeIcon?: IconName; label: string; selected?: boolean; onPress: () => void; id?: string; badge?: boolean }) {
  return (
    <View
      role="tab"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.selected }}
      testID={props.id}
      onPress={props.onPress}
      classList={{
        "bg-accent": isOmarchy() && !!props.selected,
        "rounded-(--radius) px-3 py-2": isOmarchy(),
        "rounded-xl px-3 py-2.5": !isOmarchy(),
        "justify-center": !railLabels(),
      }}
      class="flex-row items-center gap-3 hover:bg-muted active:bg-muted"
    >
      <Icon name={props.selected && props.activeIcon ? props.activeIcon : props.icon} size={isOmarchy() ? 18 : 24} />
      <If when={railLabels()}>
        <Text classList={{ "font-bold": !!props.selected && !isOmarchy(), "text-sm": isOmarchy(), "text-lg": !isOmarchy() }} class="line-clamp-1 flex-1 text-foreground">
          {props.label}
        </Text>
        <If when={props.badge}>
          <View class="min-w-5 items-center rounded-full bg-primary px-1.5">
            <Text class="text-xs font-bold text-primary-foreground">4</Text>
          </View>
        </If>
      </If>
    </View>
  );
}

function Sidebar() {
  return (
    <View
      classList={{
        "w-[244px] px-3": railLabels(),
        "w-[60px] items-center px-2": !railLabels(),
        "gap-0.5 pt-4": isOmarchy(),
        "gap-1 pt-6": !isOmarchy(),
      }}
      class="border-r border-border bg-background"
      testID="classic-sidebar"
    >
      <Image2 />
      <Each of={TABS}>
        {(t) => (
          <NavRow
            icon={TAB_META[t()].icon}
            activeIcon={TAB_META[t()].active}
            label={TAB_META[t()].label}
            selected={tab() === t()}
            id={`classic-tab-${t()}`}
            badge={t() === "notifications"}
            onPress={() => selectTab(t())}
          />
        )}
      </Each>
      <View class="mt-4">
        <View
          role="button"
          accessibilityLabel="New post"
          testID="classic-new-post"
          onPress={() => openComposer()}
          classList={{ "rounded-(--radius-pill) py-2": isOmarchy(), "rounded-full py-3": !isOmarchy(), "w-11 h-11": !railLabels() }}
          class="flex-row items-center justify-center gap-2 bg-primary hover:bg-primary/90 active:bg-primary/85"
        >
          <Icon name="pencil" size={isOmarchy() ? 15 : 18} color="#ffffff" />
          <If when={railLabels()}>
            <Text classList={{ "text-sm": isOmarchy(), "text-base": !isOmarchy() }} class="font-bold text-primary-foreground">
              New Post
            </Text>
          </If>
        </View>
      </View>
      <If when={canDeck()}>
        <View class="mt-1">
          <NavRow icon="columns" label="Deck" id="classic-deck" onPress={() => layoutPref.set("deck")} />
        </View>
      </If>
    </View>
  );
}
function Image2() {
  return <Image src={logo} style={{ width: 30, height: 26 }} class={railLabels() ? "mb-4 ml-3" : "mb-4"} />;
}

/** Narrow windows outside Omarchy: a bottom tab strip, as the phone app. */
function BottomTabs() {
  return (
    <View class="flex-row border-t border-border bg-background">
      <Each of={TABS}>
        {(t) => (
          <View role="tab" accessibilityLabel={TAB_META[t()].label} accessibilityState={{ selected: tab() === t() }} testID={`classic-bottom-${t()}`} onPress={() => selectTab(t())} class="flex-1 items-center py-3 active:bg-muted">
            <Icon name={tab() === t() ? TAB_META[t()].active : TAB_META[t()].icon} size={24} />
          </View>
        )}
      </Each>
    </View>
  );
}

function Fab() {
  return (
    <View
      role="button"
      accessibilityLabel="New post"
      testID="classic-fab"
      onPress={() => openComposer()}
      classList={{ "rounded-2xl": isMaterial(), "rounded-full shadow-lg": !isMaterial() }}
      class="absolute right-4 h-14 w-14 items-center justify-center bg-primary"
      style={{ bottom: mobile ? 100 : 80 }}
    >
      <Icon name="pencil" size={24} color="#ffffff" />
    </View>
  );
}

// ---------------- page header (bsky-nsh ui.tsx Header) ----------------
function Header(props: { title: string; onBack?: () => void; right?: JSX.Element }) {
  return (
    <View classList={{ "h-11": isOmarchy(), "h-14": !isOmarchy() }} class="flex-row items-center gap-3 border-b border-border bg-background px-4">
      <If when={props.onBack}>
        <View role="button" accessibilityLabel="Back" testID="classic-back" onPress={() => props.onBack?.()} class={`rounded-(--radius-pill) p-1.5 ${pressCls("control")}`}>
          <Icon name="back" size={isOmarchy() ? 16 : 20} />
        </View>
      </If>
      <Text classList={{ "text-sm font-semibold": isOmarchy(), "text-lg font-bold": !isOmarchy() }} class="line-clamp-1 flex-1 text-foreground">
        {props.title}
      </Text>
      {props.right}
    </View>
  );
}

// ---------------- tab strips ----------------
function TabStrip<T extends string>(props: { tabs: readonly T[]; value: T; label: (t: T) => string; onChange: (t: T) => void; id?: string }) {
  return (
    <View classList={{ "gap-1 px-3 py-2": isOmarchy() }} class="flex-row border-b border-border bg-background" testID={props.id}>
      <Each of={[...props.tabs]}>
        {(t) => (
          <View
            role="tab"
            accessibilityLabel={props.label(t())}
            accessibilityState={{ selected: props.value === t() }}
            onPress={() => props.onChange(t())}
            classList={{ "bg-accent": isOmarchy() && props.value === t() }}
            class={`flex-row items-center gap-2 ${isOmarchy() ? "rounded-(--radius) px-3 py-1 hover:bg-muted" : `flex-1 justify-center pt-3 ${pressCls()}`}`}
          >
            <View class="items-center">
              <Text
                classList={{
                  "text-foreground": props.value === t(),
                  "text-muted-foreground": props.value !== t(),
                  "text-sm font-medium": isOmarchy() || isMaterial(),
                  "text-[15px] font-semibold": !isOmarchy() && !isMaterial(),
                  "pb-2.5": !isOmarchy(),
                }}
              >
                {props.label(t())}
              </Text>
              <If when={!isOmarchy()}>
                <View classList={{ "bg-primary": props.value === t() }} class="h-[3px] w-12 rounded-full" />
              </If>
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

// ---------------- lists ----------------
function keyOf(i: Item) {
  return i.kind === "post" ? i.post.key : i.notif.key;
}
function ItemRow(props: { item: Item }) {
  const it = () => props.item;
  return (
    <If when={it().kind === "post"} else={<NotifCard notif={(it() as Extract<Item, { kind: "notif" }>).notif} />}>
      <PostCard classic post={(it() as Extract<Item, { kind: "post" }>).post} testID={`classic-${keyOf(it())}`} />
    </If>
  );
}
function Feed(props: { rows: () => Item[]; id: string }) {
  return (
    <List each={props.rows()} keyExtractor={keyOf} estimatedItemSize={190} class="flex-1 bg-background" testID={props.id}>
      {(item) => <ItemRow item={item()} />}
    </List>
  );
}
const rowsForKey = (key: string, type: "home" | "feed" | "notifications" | "search" | "profile", profile?: Author) => {
  const rows = itemsOf(key, type, profile, 120);
  return () => rows;
};

const HOME_TABS = [
  { id: "c-following", label: "Following" },
  { id: "c-discover", label: "Discover" },
  { id: "c-science", label: "Science" },
] as const;
type HomeTabId = (typeof HOME_TABS)[number]["id"];
const homeTab = signal<HomeTabId>("c-following");
const homeRows: Record<HomeTabId, () => Item[]> = {
  "c-following": () => [...(homeColumnRows()() ?? []).filter((i) => i.kind === "post" && i.post.key.startsWith("mine:")), ...rowsForKey("c-following", "home")()],
  "c-discover": rowsForKey("c-discover", "feed"),
  "c-science": rowsForKey("c-science", "feed"),
};

function Home() {
  return (
    <View class="flex-1 bg-background">
      <TabStrip tabs={HOME_TABS.map((t) => t.id)} value={homeTab()} label={(id) => HOME_TABS.find((t) => t.id === id)?.label ?? id} onChange={(id) => homeTab.set(id)} id="classic-home-tabs" />
      <Each of={HOME_TABS} key={(t) => t.id}>
        {(t) => (
          <View class="flex-1" style={{ display: homeTab() === t().id ? "flex" : "none" }}>
            <Feed rows={homeRows[t().id]} id={`classic-feed-${t().id}`} />
          </View>
        )}
      </Each>
    </View>
  );
}

const searchRows = rowsForKey("c-discover", "search");
const searchKind = signal<"posts" | "people">("posts");
function Explore() {
  return (
    <View class="flex-1 bg-background">
      <View class="gap-2 border-b border-border p-3">
        <View
          classList={{ "h-9 rounded-(--radius) border border-input px-3": isOmarchy(), "h-10 rounded-full bg-muted px-3.5": !isOmarchy() }}
          class="flex-row items-center gap-2"
        >
          <Icon name="search" size={isOmarchy() ? 15 : 18} />
          <Input class="h-full flex-1 text-[15px] text-foreground placeholder:text-muted-foreground" placeholder="Search posts, people and #tags" />
        </View>
      </View>
      <TabStrip tabs={["posts", "people"] as const} value={searchKind()} label={(k) => (k === "posts" ? "Posts" : "People")} onChange={(k) => searchKind.set(k)} />
      <If when={searchKind() === "posts"} else={<PeopleList />}>
        <Feed rows={searchRows} id="classic-search" />
      </If>
    </View>
  );
}
function PeopleList() {
  return (
    <List each={AUTHORS} keyExtractor={(a: Author) => String(a.n)} estimatedItemSize={72} class="flex-1 bg-background">
      {(a) => (
        <View role="button" accessibilityLabel={a().name} onPress={() => openProfile(a())} class={`flex-row items-center gap-3 border-b border-border px-4 py-3 ${pressCls()}`}>
          <Avatar src={a().avatar} size={42} />
          <View class="min-w-0 flex-1">
            <Text class="line-clamp-1 text-[15px] font-bold text-foreground">{a().name}</Text>
            <Text class="line-clamp-1 text-sm text-muted-foreground">@{a().handle}</Text>
          </View>
        </View>
      )}
    </List>
  );
}

const notifRows = rowsForKey("c-notifications", "notifications");
function Notifications() {
  return <Feed rows={notifRows} id="classic-notifications" />;
}

function ProfileRoot() {
  return <ProfileView author={ME.n} me />;
}

/** bsky-nsh's profile header (screens/Profile.tsx): banner, overlapping avatar, actions, name, stats, bio, tabs. */
function ProfileView(props: { author: number; me?: boolean }) {
  const a = () => AUTHORS[props.author];
  const rows = rowsForKey(`c-profile-${props.author}`, "profile", AUTHORS[props.author]);
  const pill = `rounded-(--radius-pill) border border-border px-4 py-1.5 ${pressCls()}`;
  return (
    <View class="flex-1 bg-background" testID="classic-profile">
      <View class="bg-background">
        <Image src={a().banner} class="bg-muted" style={{ width: "100%", height: 128, objectFit: "cover" }} />
        <View class="px-4">
          <View class="-mt-10 flex-row items-end justify-between">
            <View class={`border-4 border-background ${isOmarchy() ? "rounded-(--radius)" : "rounded-full"}`}>
              <Avatar src={a().avatar} size={84} />
            </View>
            <If
              when={props.me}
              else={
                <View class="flex-row items-center gap-2">
                  <View role="button" accessibilityLabel="Follow" class="rounded-(--radius-pill) bg-primary px-4 py-1.5 hover:bg-primary/90">
                    <Text class="text-sm font-semibold text-primary-foreground">+ Follow</Text>
                  </View>
                  <View role="button" accessibilityLabel="More options" class={`rounded-(--radius-pill) border border-border p-1.5 ${pressCls()}`}>
                    <Icon name="dots" size={18} />
                  </View>
                </View>
              }
            >
              <View class="flex-row items-center gap-2">
                <View role="button" accessibilityLabel="Edit profile" class={pill}>
                  <Text class="text-sm font-semibold text-foreground">Edit profile</Text>
                </View>
                <View role="button" accessibilityLabel="Settings" testID="classic-settings-button" onPress={() => push({ name: "settings" })} class={pill}>
                  <Text class="text-sm font-semibold text-foreground">Settings</Text>
                </View>
              </View>
            </If>
          </View>
          <Text class="mt-2 text-[26px] font-bold text-foreground">{a().name}</Text>
          <Text class="text-[15px] text-muted-foreground">@{a().handle}</Text>
          <View class="mt-2 flex-row gap-3">
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().followers)}</Text> followers</Text>
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().following)}</Text> following</Text>
            <Text class="text-sm text-muted-foreground"><Text class="font-bold text-foreground">{compact(a().posts)}</Text> posts</Text>
          </View>
          <View class="mt-2">
            <RichText text={a().bio} />
          </View>
        </View>
        <View class="mt-3">
          <TabStrip tabs={["Posts", "Replies", "Media"] as const} value="Posts" label={(t) => t} onChange={() => {}} />
        </View>
      </View>
      <Feed rows={rows} id={`classic-profile-${props.author}`} />
    </View>
  );
}

// ---------------- settings (bsky-nsh Settings, with the deck entry added) ----------------
function Row(props: { label: string; detail?: string; onPress: () => void; id?: string; destructive?: boolean }) {
  return (
    <View role="button" accessibilityLabel={props.label} testID={props.id} onPress={props.onPress} class={`flex-row items-center border-b border-border px-4 py-4 ${pressCls()}`}>
      <Text classList={{ "text-destructive": !!props.destructive, "text-foreground": !!props.destructive === false }} class="flex-1 text-base">
        {props.label}
      </Text>
      <If when={props.detail}>
        <Text class="text-sm text-muted-foreground">{props.detail}</Text>
      </If>
    </View>
  );
}
function Settings() {
  return (
    <View class="flex-1 bg-background" testID="classic-settings">
      <View class="flex-row items-center gap-3 border-b border-border p-4">
        <Avatar src={ME.avatar} size={48} />
        <View>
          <Text class="text-base font-bold text-foreground">@{ME.handle}</Text>
          <Text class="text-sm text-muted-foreground">bsky.social</Text>
        </View>
      </View>
      <Row label="Appearance" detail="System" onPress={() => {}} />
      <If when={canDeck()}>
        <Row label="Layout" detail="Classic · Switch to deck" id="settings-layout" onPress={() => layoutPref.set("deck")} />
      </If>
      <Row label="Languages" onPress={() => {}} />
      <Row label="Saved posts" onPress={() => {}} />
      <Row label="Following feed preferences" onPress={() => {}} />
      <Row label="Thread preferences" onPress={() => {}} />
      <Row label="Feeds" onPress={() => {}} />
      <Row label="Muted words & tags" onPress={() => {}} />
      <Row label="Privacy policy" onPress={() => {}} />
      <Row label="Terms of service" onPress={() => {}} />
      <Row label="Source code" detail="bluesky-social/social-app" onPress={() => {}} />
      <Row label="Sign out" destructive onPress={() => {}} />
    </View>
  );
}

// ---------------- pages ----------------
function RootScreen(props: { tab: Tab }) {
  switch (props.tab) {
    case "home":
      return <Home />;
    case "search":
      return <Explore />;
    case "notifications":
      return <Notifications />;
    case "profile":
      return <ProfileRoot />;
  }
}

function Page(props: { tab: Tab; route: ClassicRoute; depth: () => number }) {
  const r = props.route;
  return (
    <NavPage
      title={titleOf(props.tab, r)}
      header={<Header title={titleOf(props.tab, r)} onBack={props.depth() > 0 ? pop : undefined} />}
      headerTitleAlign="left"
      headerShadowVisible={false}
      headerClass="bg-background text-foreground tint-foreground"
      class="flex-1 bg-background"
    >
      {r.name === "root" ? (
        <RootScreen tab={props.tab} />
      ) : r.name === "settings" ? (
        <Settings />
      ) : r.name === "post" ? (
        <ThreadPage postKey={r.key ?? ""} />
      ) : (
        <ProfileView author={r.author ?? ME.n} />
      )}
    </NavPage>
  );
}

export function ClassicShell() {
  return (
    <View class="flex-1 flex-row bg-background" testID="classic">
      <If when={showRail()}>
        <Sidebar />
      </If>
      <View class="flex-1" classList={{ "max-w-[680px] border-r border-border": wide() }}>
        <View class="flex-1">
          <Each of={TABS}>
            {(t) => (
              <View class="flex-1" style={{ display: tab() === t() ? "flex" : "none" }}>
                <NavStack state={stacks[t()]} class="flex-1">
                  {(route, index) => <Page tab={t()} route={route} depth={index} />}
                </NavStack>
              </View>
            )}
          </Each>
        </View>
        <If when={!mobile && !showRail()}>
          <BottomTabs />
        </If>
      </View>
      <If when={!showRail()}>
        <Fab />
      </If>
    </View>
  );
}
