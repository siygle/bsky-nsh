// Bluesky, rewritten on Native Shell (NSH).
// One codebase: UIKit on iOS, Android views, AppKit, GTK 4, Win32 and the web.
import { Image, mount, platform, Text, token, View, windowSize } from "nsh";
import { NavPage, NavStack } from "nsh/base";
import { Window } from "nsh/desktop";
import { Icon as TabIcon, TabBar } from "nsh/mobile";
import * as api from "./src/api";
import { Composer } from "./src/Composer";
import { Home } from "./src/screens/Home";
import { Login } from "./src/screens/Login";
import { Notifications } from "./src/screens/Notifications";
import { Profile } from "./src/screens/Profile";
import { Search } from "./src/screens/Search";
import { Settings } from "./src/screens/Settings";
import { Thread } from "./src/screens/Thread";
import { openComposer, pollUnread, pop, selectTab, stacks, tab, TABS, toast, unread, type Route, type Tab } from "./src/state";
import { Header, Icon, icons, type IconName } from "./src/ui";
import logo from "./assets/logo.png";

const mobile = platform.os === "ios" || platform.os === "android";
const wide = () => !mobile && windowSize().width >= 800;

const TAB_META: Record<Tab, { label: string; icon: IconName; active: IconName; symbol: string }> = {
  home: { label: "Home", icon: "home", active: "homeFill", symbol: "house" },
  search: { label: "Explore", icon: "search", active: "searchFill", symbol: "magnifyingglass" },
  notifications: { label: "Notifications", icon: "bell", active: "bellFill", symbol: "bell" },
  profile: { label: "Profile", icon: "person", active: "personFill", symbol: "person" },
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

function Page(props: { tab: Tab; route: Route; depth: number }) {
  const title = titleOf(props.tab, props.route);
  const r = props.route;
  return (
    <NavPage
      title={title}
      headerLargeTitle={false}
      header={<Header title={title} onBack={props.depth > 0 ? pop : undefined} />}
      class="flex-1 bg-background"
    >
      {r.name === "root" ? (
        <RootScreen tab={props.tab} />
      ) : r.name === "profile" ? (
        <Profile actor={r.actor} />
      ) : r.name === "thread" ? (
        <Thread uri={r.uri} />
      ) : r.name === "search" ? (
        <Search initialQuery={r.q} />
      ) : (
        <Settings />
      )}
    </NavPage>
  );
}

function Sidebar() {
  return (
    <View class="w-[240px] gap-1 border-r border-border bg-background px-4 pt-6">
      <Image src={logo} style={{ width: 36, height: 32 }} class="mb-4 ml-3" />
      <Each of={TABS}>
        {(t) => (
          <View
            role="tab"
            accessibilityLabel={TAB_META[t()].label}
            accessibilityState={{ selected: tab() === t() }}
            onPress={() => selectTab(t())}
            class="flex-row items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-muted active:bg-muted"
          >
            <Icon name={tab() === t() ? TAB_META[t()].active : TAB_META[t()].icon} size={24} />
            <Text classList={{ "font-bold": tab() === t() }} class="text-lg text-foreground">
              {TAB_META[t()].label}
            </Text>
            <If when={t() === "notifications" && unread() > 0}>
              <View class="rounded-full bg-primary px-1.5">
                <Text class="text-xs font-bold text-primary-foreground">{unread() > 30 ? "30+" : unread()}</Text>
              </View>
            </If>
          </View>
        )}
      </Each>
      <View class="mt-4">
        <View role="button" accessibilityLabel="New post" onPress={() => openComposer()} class="flex-row items-center justify-center gap-2 rounded-full bg-primary py-3 active:bg-primary/85">
          <Icon name="pencil" size={18} color="#ffffff" />
          <Text class="text-base font-bold text-primary-foreground">New Post</Text>
        </View>
      </View>
    </View>
  );
}

/** Desktop/web tab strip for narrow windows (phones use the system TabBar). */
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

function App() {
  api.restoreSession().then(pollUnread);
  setInterval(pollUnread, 60_000);

  const svg = (name: IconName) => icons[name].url;
  return (
    <View class="flex-1 flex-row bg-background">
      <If when={wide()}>
        <Sidebar />
      </If>
      <View class="flex-1" classList={{ "max-w-[640px] border-r border-border": wide() }}>
        <If when={api.sessionReady()}>
          <View class="flex-1">
            <Each of={TABS}>
              {(t) => (
                <View class="flex-1" style={{ display: tab() === t() ? "flex" : "none" }}>
                  <NavStack state={stacks[t()]} class="flex-1">
                    {(route, index) => <Page tab={t()} route={route} depth={index()} />}
                  </NavStack>
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={!mobile && !wide()}>
          <BottomTabs />
        </If>
        <If when={mobile}>
          <TabBar
            items={TABS.map((t) => ({
              title: TAB_META[t].label,
              icon: <TabIcon symbol={TAB_META[t].symbol} svg={svg(TAB_META[t].icon)} />,
              selectedIcon: <TabIcon symbol={`${TAB_META[t].symbol}.fill`} svg={svg(TAB_META[t].active)} />,
              badge: t === "notifications" && unread() > 0 ? String(unread()) : null,
            }))}
            selectedIndex={TABS.indexOf(tab())}
            onChange={({ index }) => selectTab(TABS[index])}
          />
        </If>
      </View>

      {/* Compose button, bottom right, as on the official app's phones. */}
      <If when={!wide()}>
        <View
          role="button"
          accessibilityLabel="New post"
          onPress={() => openComposer()}
          class="absolute right-5 h-14 w-14 items-center justify-center rounded-full bg-primary shadow-lg active:scale-95"
          style={{ bottom: mobile ? 100 : 80 }}
        >
          <Icon name="pencil" size={24} color="#ffffff" />
        </View>
      </If>

      <If when={toast()}>
        <View class="pointer-events-none absolute inset-x-0 top-0 items-center pt-[calc(env(safe-area-inset-top)+12px)]">
          <View class="rounded-full bg-foreground px-4 py-2.5 shadow-lg">
            <Text class="text-sm font-semibold" style={{ color: token("background") }}>
              {toast()}
            </Text>
          </View>
        </View>
      </If>

      <Composer />
    </View>
  );
}

mount(() => (
  <Window id="main">
    <App />
  </Window>
));
