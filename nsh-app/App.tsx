// Bluesky, rewritten on Native Shell (NSH).
// One codebase, each platform in its own idiom (src/look.ts):
//  - Linux on Omarchy: the desktop's theme, font and rounding, live; keyboard first; an icon rail when narrow.
//  - Android: Material 3: the system navigation bar, a FAB, snackbars, ripples, haptics.
//  - elsewhere: the original Bluesky look.
import { Image, keymap, mount, platform, Text, UrlScheme, View, windowSize } from "nsh";
import { Dialog, NavPage, NavStack } from "nsh/base";
import { Window } from "nsh/desktop";
import { Icon as TabIcon, TabBar } from "nsh/mobile";
import * as api from "./src/api";
import { Composer } from "./src/Composer";
import { PageActive } from "./src/Feed";
import { activeTarget, helpOpen, SHORTCUTS } from "./src/keys";
import { isDesktop, isMaterial, isOmarchy, look, ripple } from "./src/look";
import { followOmarchy } from "./src/omarchy";
import { cycleHomeFeed } from "./src/screens/Home";
import { EditProfile } from "./src/screens/EditProfile";
import { Home } from "./src/screens/Home";
import { Languages } from "./src/screens/Languages";
import { loadLanguages } from "./src/languages";
import { ListPage } from "./src/screens/Lists";
import { FeedPage, Feeds } from "./src/screens/Feeds";
import { Login } from "./src/screens/Login";
import { Notifications } from "./src/screens/Notifications";
import { FollowingFeedPrefs, MutedWords, ThreadPrefs } from "./src/screens/Preferences";
import { People, PEOPLE_TITLES, Quotes, Saved } from "./src/screens/People";
import { Profile } from "./src/screens/Profile";
import { Search } from "./src/screens/Search";
import { Settings } from "./src/screens/Settings";
import { Thread } from "./src/screens/Thread";
import {
  composer, loadAppearance, loadOAuthClient, openComposer, pollUnread, pop, searchFocus, selectTab, showToast, stacks, tab, TABS, toast,
  toggleLike, toggleRepost, unread, type Route, type Tab,
} from "./src/state";
import { tabSvgs } from "./src/tabIcons";
import { Header, Icon, Kbd, type IconName } from "./src/ui";
import logo from "./assets/logo.png";

const mobile = platform.os === "ios" || platform.os === "android";
const wide = () => !mobile && windowSize().width >= 800;
/** Omarchy keeps its navigation on screen at every width: labels when wide, an icon rail when tiled narrow. */
const showRail = () => isOmarchy() || wide();
const railLabels = () => wide();

const TAB_META: Record<Tab, { label: string; icon: IconName; active: IconName; key: string }> = {
  home: { label: "Home", icon: "home", active: "homeFill", key: "1" },
  search: { label: "Explore", icon: "search", active: "searchFill", key: "2" },
  notifications: { label: "Notifications", icon: "bell", active: "bellFill", key: "3" },
  profile: { label: "Profile", icon: "person", active: "personFill", key: "4" },
};

function titleOf(t: Tab, r: Route) {
  switch (r.name) {
    case "root":
      return TAB_META[t].label;
    case "profile":
      return "Profile";
    case "thread":
      return "Post";
    case "search":
      return r.q;
    case "settings":
      return "Settings";
    case "people":
      return PEOPLE_TITLES[r.kind];
    case "quotes":
      return "Quotes";
    case "saved":
      return "Saved posts";
    case "editProfile":
      return "Edit profile";
    case "feedPrefs":
      return "Following feed";
    case "threadPrefs":
      return "Threads";
    case "languages":
      return "Languages";
    case "mutedWords":
      return "Muted words & tags";
    case "list":
      return "List";
    case "feed":
      return "Feed";
    case "feeds":
      return "Feeds";
  }
}

function RootScreen(props: { tab: Tab }) {
  switch (props.tab) {
    case "home":
      return <Home />;
    case "search":
      return <Search />;
    case "notifications":
      return <If when={api.session()} else={<Login />}>{() => <Notifications />}</If>;
    case "profile":
      return <If when={api.session()} else={<Login />}>{(s) => <Profile actor={s().did} />}</If>;
  }
}

function Page(props: { tab: Tab; route: Route; depth: () => number }) {
  const title = titleOf(props.tab, props.route);
  const r = props.route;
  // Lists on this page take the keyboard only while it is the top page of the tab showing.
  const active = () => tab() === props.tab && stacks[props.tab].routes().length - 1 === props.depth();
  return (
    <NavPage
      title={title}
      header={<Header title={title} onBack={props.depth() > 0 ? pop : undefined} />}
      // Material 3 top app bar: title at the start, on the page's surface.
      headerTitleAlign="left"
      headerShadowVisible={false}
      headerClass="bg-background text-foreground tint-foreground"
      class="flex-1 bg-background"
    >
      <PageActive.Provider value={active}>
        {r.name === "root" ? (
          <RootScreen tab={props.tab} />
        ) : r.name === "profile" ? (
          <Profile actor={r.actor} />
        ) : r.name === "thread" ? (
          <Thread uri={r.uri} />
        ) : r.name === "search" ? (
          <Search initialQuery={r.q} />
        ) : r.name === "people" ? (
          <People kind={r.kind} subject={r.subject} />
        ) : r.name === "quotes" ? (
          <Quotes uri={r.uri} />
        ) : r.name === "saved" ? (
          <Saved />
        ) : r.name === "editProfile" ? (
          <EditProfile displayName={r.displayName} description={r.description} />
        ) : r.name === "feedPrefs" ? (
          <FollowingFeedPrefs />
        ) : r.name === "threadPrefs" ? (
          <ThreadPrefs />
        ) : r.name === "languages" ? (
          <Languages />
        ) : r.name === "mutedWords" ? (
          <MutedWords />
        ) : r.name === "list" ? (
          <ListPage uri={r.uri} />
        ) : r.name === "feed" ? (
          <FeedPage uri={r.uri} />
        ) : r.name === "feeds" ? (
          <Feeds />
        ) : (
          <Settings />
        )}
      </PageActive.Provider>
    </NavPage>
  );
}

function Badge() {
  return (
    <If when={unread() > 0}>
      <View class="min-w-5 items-center rounded-full bg-primary px-1.5">
        <Text class="text-xs font-bold text-primary-foreground">{unread() > 30 ? "30+" : unread()}</Text>
      </View>
    </If>
  );
}

/** Desktop navigation. Omarchy: compact rows with key hints, the selected one filled, as the shell's menus. */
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
    >
      <Image src={logo} style={{ width: 30, height: 26 }} class={railLabels() ? "mb-4 ml-3" : "mb-4"} />
      <Each of={TABS}>
        {(t) => (
          <View
            role="tab"
            accessibilityLabel={TAB_META[t()].label}
            accessibilityState={{ selected: tab() === t() }}
            onPress={() => selectTab(t())}
            classList={{
              "bg-accent": isOmarchy() && tab() === t(),
              "rounded-(--radius) px-3 py-2": isOmarchy(),
              "rounded-xl px-3 py-2.5": !isOmarchy(),
              "justify-center": !railLabels(),
            }}
            class="flex-row items-center gap-3 hover:bg-muted active:bg-muted"
          >
            <Icon name={tab() === t() ? TAB_META[t()].active : TAB_META[t()].icon} size={isOmarchy() ? 18 : 24} />
            <If when={railLabels()}>
              <Text
                classList={{ "font-bold": tab() === t() && !isOmarchy(), "text-sm": isOmarchy(), "text-lg": !isOmarchy() }}
                class="line-clamp-1 flex-1 text-foreground"
              >
                {TAB_META[t()].label}
              </Text>
              <If when={t() === "notifications"}>
                <Badge />
              </If>
              <If when={isOmarchy()}>
                <Text class="font-mono text-[11px] text-muted-foreground">{TAB_META[t()].key}</Text>
              </If>
            </If>
          </View>
        )}
      </Each>
      <View class="mt-4">
        <View
          role="button"
          accessibilityLabel="New post"
          onPress={() => openComposer()}
          classList={{ "rounded-(--radius-pill) py-2": isOmarchy(), "rounded-full py-3": !isOmarchy(), "w-11 h-11": !railLabels() }}
          class="flex-row items-center justify-center gap-2 bg-primary hover:bg-primary/90 active:bg-primary/85"
        >
          <Icon name="pencil" size={isOmarchy() ? 15 : 18} color="#ffffff" />
          <If when={railLabels()}>
            <Text classList={{ "text-sm": isOmarchy(), "text-base": !isOmarchy() }} class="font-bold text-primary-foreground">
              New Post
            </Text>
            <If when={isOmarchy()}>
              <Kbd keys="n" onAccent />
            </If>
          </If>
        </View>
      </View>
      <If when={isOmarchy() && railLabels()}>
        <View class="mt-auto mb-3 flex-row items-center gap-2 px-3">
          <Kbd keys="?" />
          <Text class="text-xs text-muted-foreground">Shortcuts</Text>
        </View>
      </If>
    </View>
  );
}

/** Narrow windows outside Omarchy (GNOME, KDE, Windows, the web): a bottom tab strip, as the phone app. */
function BottomTabs() {
  return (
    <View class="flex-row border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
      <Each of={TABS}>
        {(t) => (
          <View role="tab" accessibilityLabel={TAB_META[t()].label} accessibilityState={{ selected: tab() === t() }} onPress={() => selectTab(t())} class="flex-1 items-center py-3 active:bg-muted">
            <Icon name={tab() === t() ? TAB_META[t()].active : TAB_META[t()].icon} size={24} />
          </View>
        )}
      </Each>
    </View>
  );
}

/** Material 3 FAB on Android (16dp corners, elevated); a round button on iOS and narrow non-Omarchy windows. */
function Fab() {
  return (
    <View
      role="button"
      accessibilityLabel="New post"
      onPress={() => openComposer()}
      android={{ ...ripple(), elevation: 6 }}
      classList={{ "rounded-2xl": isMaterial(), "rounded-full shadow-lg active:scale-95": !isMaterial() }}
      class="absolute right-4 h-14 w-14 items-center justify-center bg-primary transition-all duration-200"
      // Material lifts the FAB over a snackbar rather than letting it cover it.
      style={{ bottom: mobile ? (isMaterial() ? (toast() ? 164 : 96) : 100) : 80 }}
    >
      <Icon name="pencil" size={24} color="#ffffff" />
    </View>
  );
}

/** Feedback. Material: a snackbar above the navigation bar. Omarchy: a notification at the top right,
 *  framed in the accent as the desktop's own. Elsewhere: a pill at the top. */
function Toast() {
  return (
    <If when={toast()}>
      <If when={isMaterial()}>
        <View class="pointer-events-none absolute inset-x-0 items-center px-4" style={{ bottom: 92 }}>
          <View class="w-full max-w-[560px] rounded-[4px] bg-foreground px-4 py-3.5" android={{ elevation: 6 }}>
            <Text class="text-sm text-background">{toast()}</Text>
          </View>
        </View>
      </If>
      <If when={isOmarchy()}>
        <View class="pointer-events-none absolute right-3 top-3">
          <View class="min-w-[260px] rounded-(--radius) border-2 border-primary bg-background px-4 py-3">
            <Text class="text-sm text-foreground">{toast()}</Text>
          </View>
        </View>
      </If>
      <If when={!isMaterial() && !isOmarchy()}>
        <View class="pointer-events-none absolute inset-x-0 top-0 items-center pt-[calc(env(safe-area-inset-top)+12px)]">
          <View class="rounded-full bg-foreground px-4 py-2.5 shadow-lg">
            <Text class="text-sm font-semibold text-background">{toast()}</Text>
          </View>
        </View>
      </If>
    </If>
  );
}

function ShortcutHelp() {
  return (
    <Dialog
      open={helpOpen()}
      animation="fade"
      onOpenChange={(e) => helpOpen.set(e.open)}
      backdropClass="bg-background/50"
      class="m-auto w-[420px] gap-1 rounded-(--radius) border-2 border-primary bg-background p-4"
      accessibilityLabel="Keyboard shortcuts"
      testID="shortcuts"
    >
      <Text class="mb-2 text-sm font-semibold text-foreground">Keyboard shortcuts</Text>
      <Each of={SHORTCUTS}>
        {(s) => (
          <View class="flex-row items-center gap-4 py-1">
            <Text class="line-clamp-1 flex-1 text-sm text-foreground">{s()[1]}</Text>
            <Kbd keys={s()[0]} />
          </View>
        )}
      </Each>
    </Dialog>
  );
}

/** Desktop keys, Bluesky web's own set: j/k move, Enter opens, l like, r reply, t repost, q quote, n new post, / search. */
function bindKeys() {
  if (!isDesktop) return;
  const cur = () => activeTarget();
  const post = () => cur()?.post?.();
  const idle = () => !composer() && !helpOpen();
  const on = (fn: () => void) => () => idle() && fn();
  keymap.bind(
    {
      j: on(() => cur()?.move(1)),
      down: on(() => cur()?.move(1)),
      k: on(() => cur()?.move(-1)),
      up: on(() => cur()?.move(-1)),
      enter: on(() => cur()?.open()),
      o: on(() => cur()?.open()),
      l: on(() => {
        const p = post();
        if (p) toggleLike(p);
      }),
      r: on(() => {
        const p = post();
        if (p) openComposer({ replyTo: p });
      }),
      t: on(() => {
        const p = post();
        if (p) toggleRepost(p);
      }),
      q: on(() => {
        const p = post();
        if (p) openComposer({ quote: p });
      }),
      n: on(() => openComposer()),
      ".": on(() => cur()?.refresh()),
      "/": on(() => {
        selectTab("search");
        stacks.search.popToRoot();
        searchFocus.update((n) => n + 1);
      }),
      "shift+/": on(() => helpOpen.set(true)),
      "1": on(() => selectTab("home")),
      "2": on(() => selectTab("search")),
      "3": on(() => selectTab("notifications")),
      "4": on(() => selectTab("profile")),
      "[": on(() => cycleHomeFeed(-1)),
      "]": on(() => cycleHomeFeed(1)),
    },
    { when: "notEditing" },
  );
}

/** Settings and its pages: the FAB would cover their bottom-right controls (toggles). */
const SETTINGS_PAGES: Route["name"][] = ["settings", "languages", "feedPrefs", "threadPrefs", "mutedWords"];
const onSettings = () => {
  const routes = stacks[tab()].routes();
  return SETTINGS_PAGES.includes(routes[routes.length - 1].name);
};

function App() {
  followOmarchy();
  loadAppearance();
  loadOAuthClient();
  api.setBeforeSignIn(loadOAuthClient);
  loadLanguages();
  // The OAuth callback (io.github.siygle:/callback) comes back as a link; the launch link included.
  UrlScheme.on("open", ({ url }) => {
    api.handleCallback(url).then((signedIn) => {
      if (!signedIn) return;
      showToast(`Signed in as @${api.session()!.handle}`);
      pollUnread();
    });
  });
  api.restoreSession().then(pollUnread);
  setInterval(pollUnread, 60_000);
  bindKeys();

  return (
    <View class="flex-1 flex-row bg-background" testID={`look-${look()}`}>
      <If when={showRail()}>
        <Sidebar />
      </If>
      <View class="flex-1" classList={{ "max-w-[680px] border-r border-border": wide() }}>
        <If when={api.sessionReady()}>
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
        </If>
        <If when={!mobile && !showRail()}>
          <BottomTabs />
        </If>
        <If when={mobile}>
          <TabBar
            class="bg-background"
            items={TABS.map((t) => ({
              title: TAB_META[t].label,
              icon: <TabIcon svg={tabSvgs[TAB_META[t].icon as keyof typeof tabSvgs]} />,
              selectedIcon: <TabIcon svg={tabSvgs[TAB_META[t].active as keyof typeof tabSvgs]} />,
              badge: t === "notifications" && unread() > 0 ? String(unread()) : null,
            }))}
            selectedIndex={TABS.indexOf(tab())}
            onChange={({ index }) => selectTab(TABS[index])}
          />
        </If>
      </View>

      <If when={!showRail() && !onSettings()}>
        <Fab />
      </If>
      <Toast />
      <Composer />
      <If when={isDesktop}>
        <ShortcutHelp />
      </If>
    </View>
  );
}

mount(() => (
  <Window id="main">
    <App />
  </Window>
));
