// The deck (desktops, wide windows): a slim rail, then fixed-width columns side by side in a horizontal scroll,
// each a header and one of the app's own feeds or screens. Posts and profiles open in the detail window (Detail.tsx).
import { effect, Image, resource, Scroll, signal, Text, token, untracked, View, type JSX, type ScrollRef } from "nsh";
import { Menu, MenuSeparator } from "nsh/base";
import * as api from "./api";
import {
  addColumn, columns, cycleWidth, GUTTER, KIND_ICONS, MAX_COLUMNS, moveColumn, needsSession, offsetOf, removeColumn, setWidth,
  WIDTH_KEYS, WIDTHS, type Column,
} from "./deck";
import { PagedList, PageActive } from "./Feed";
import { FeedPost } from "./Post";
import { DISCOVER, feedKey, feedPager, FOLLOWING, pinnedTabs } from "./screens/Home";
import { Login } from "./screens/Login";
import { Notifications } from "./screens/Notifications";
import { Profile } from "./screens/Profile";
import { Search } from "./screens/Search";
import { openComposer, openThread, push, setLayout, unread } from "./state";
import { Icon, IconButton, MENU_POPUP, MenuEntry, MenuLabel, type IconName } from "./ui";
import logo from "../assets/logo.png";

const WIDTH_NAMES = { S: "Small", M: "Medium", L: "Large" } as const;

function ColumnHeader(props: { col: Column; index: number; count: number; onRefresh: () => void }) {
  const c = () => props.col;
  const first = () => props.index === 0;
  const last = () => props.index === props.count - 1;
  return (
    <View class="h-[52px] flex-row items-center gap-2 border-b border-border bg-background px-3" testID={`header-${c().id}`}>
      <View class="h-8 w-8 items-center justify-center rounded-(--radius) bg-accent">
        <Icon name={KIND_ICONS[c().kind]} size={17} color={String(token("primary"))} />
      </View>
      <Text class="line-clamp-1 min-w-0 flex-1 text-[15px] font-bold text-foreground">{c().title}</Text>
      <IconButton icon="refresh" label="Refresh" id={`refresh-${c().id}`} onPress={props.onRefresh} />
      <View
        role="button"
        accessibilityLabel={`Width ${WIDTH_NAMES[c().width]}`}
        testID={`width-${c().id}`}
        onPress={() => cycleWidth(c().id)}
        class="h-6 w-6 items-center justify-center rounded-(--radius) border border-border hover:bg-muted"
      >
        <Text class="text-[11px] font-bold text-muted-foreground">{c().width}</Text>
      </View>
      <Menu placement="bottom" align="end" popupClass={MENU_POPUP} trigger={<IconButton icon="dots" label="Column options" id={`menu-${c().id}`} />}>
        <MenuEntry icon="refresh" label="Refresh" onSelect={props.onRefresh} />
        <MenuEntry icon="chevronLeft" label="Move left" disabled={first()} onSelect={() => moveColumn(c().id, -1)} />
        <MenuEntry icon="chevronRight" label="Move right" disabled={last()} onSelect={() => moveColumn(c().id, 1)} />
        <MenuSeparator class="my-1 h-px bg-border" />
        <MenuLabel>Width</MenuLabel>
        <Each of={WIDTH_KEYS}>
          {(k) => <MenuEntry label={`${WIDTH_NAMES[k()]} · ${WIDTHS[k()]}pt`} checked={c().width === k()} onSelect={() => setWidth(c().id, k())} />}
        </Each>
        <MenuSeparator class="my-1 h-px bg-border" />
        <MenuEntry icon="trash" label="Remove column" destructive disabled={props.count <= 1} onSelect={() => removeColumn(c().id)} />
      </Menu>
    </View>
  );
}

/** What a column shows: the app's own feeds and screens. */
function ColumnContent(props: { col: Column }) {
  const c = props.col;
  if (needsSession(c) && !api.session()) return <Login />;
  switch (c.kind) {
    case "timeline":
    case "feed":
    case "list":
      return (
        <PagedList
          pager={feedPager({ feed: c.kind === "feed" ? c.uri : undefined, list: c.kind === "list" ? c.uri : undefined })}
          testID={`feed-${c.id}`}
          keyOf={feedKey}
          onOpen={(i) => openThread(i.post.uri)}
          postOf={(i) => i.post}
        >
          {(item) => <FeedPost item={item()} />}
        </PagedList>
      );
    case "notifications":
      return <Notifications />;
    case "search":
      return <Search />;
    case "profile":
      return <Profile actor={c.actor!} />;
  }
}

function DeckColumn(props: { col: Column; index: number; count: number }) {
  // Refresh (and signing in or out) mounts the column's content again: every kind loads its first page anew.
  const gen = signal(0);
  const mountKey = () => `${gen()}|${api.session()?.did ?? ""}`;
  return (
    <View
      testID={`col-${props.col.id}`}
      class="h-full overflow-hidden rounded-(--radius-card) border border-border bg-background"
      style={{ width: WIDTHS[props.col.width], marginRight: GUTTER }}
    >
      <ColumnHeader col={props.col} index={props.index} count={props.count} onRefresh={() => gen.update((n) => n + 1)} />
      <Each of={[mountKey()]} key={(k) => k}>
        {() => (
          <View class="flex-1">
            <ColumnContent col={props.col} />
          </View>
        )}
      </Each>
    </View>
  );
}

function RailButton(props: { icon: IconName; label: string; onPress?: () => void; id?: string; badge?: boolean }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      testID={props.id}
      onPress={props.onPress}
      tooltip={<Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">{props.label}</Text>}
      class="h-10 w-10 items-center justify-center rounded-(--radius-card) hover:bg-muted active:bg-accent"
    >
      <Icon name={props.icon} size={21} color={String(token("muted-foreground"))} />
      <If when={props.badge}>
        <View class="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
      </If>
    </View>
  );
}

/** The columns one can add: the account's own, its pinned feeds and lists, Discover and search. */
function AddColumnMenu(props: { trigger: JSX.Element }) {
  const pinned = resource(
    () => api.session()?.did ?? "",
    async (did) => (did ? (await pinnedTabs().catch(() => [])).filter((t) => t.id !== FOLLOWING.id && t.id !== DISCOVER.id) : []),
  );
  const full = () => columns().length >= MAX_COLUMNS;
  return (
    <Menu placement="right" align="end" popupClass={MENU_POPUP} trigger={props.trigger}>
      <MenuLabel>{`Add a column (${columns().length}/${MAX_COLUMNS})`}</MenuLabel>
      <If when={api.session()}>
        {(s) => (
          <>
            <MenuEntry icon="home" label="Following" disabled={full()} onSelect={() => addColumn({ kind: "timeline", title: "Following" })} />
            <MenuEntry icon="bell" label="Notifications" disabled={full()} onSelect={() => addColumn({ kind: "notifications", title: "Notifications" })} />
            <MenuEntry icon="person" label="My profile" disabled={full()} onSelect={() => addColumn({ kind: "profile", title: `@${s().handle}`, actor: s().did })} />
          </>
        )}
      </If>
      <MenuEntry icon="compass" label="Discover" disabled={full()} onSelect={() => addColumn({ kind: "feed", title: "Discover", uri: DISCOVER.feed })} />
      <MenuEntry icon="search" label="Search" disabled={full()} onSelect={() => addColumn({ kind: "search", title: "Search" })} />
      <If when={pinned()?.length}>
        <MenuSeparator class="my-1 h-px bg-border" />
        <MenuLabel>Pinned feeds</MenuLabel>
        <Each of={pinned() ?? []} key={(t) => t.id}>
          {(t) => (
            <MenuEntry
              icon={t().list ? "list" : "hash"}
              label={t().label}
              disabled={full()}
              onSelect={() => addColumn(t().list ? { kind: "list", title: t().label, uri: t().list } : { kind: "feed", title: t().label, uri: t().feed })}
            />
          )}
        </Each>
      </If>
    </Menu>
  );
}

const scrollRequest = signal<{ id: string; n: number } | null>(null);
const scrollToColumn = (id: string) => scrollRequest.set({ id, n: (scrollRequest()?.n ?? 0) + 1 });

function Rail() {
  return (
    <View class="w-[60px] items-center gap-1 border-r border-border bg-background py-3" testID="rail">
      <Image src={logo} style={{ width: 28, height: 25 }} class="mb-3 mt-1" />
      <View
        role="button"
        accessibilityLabel="New post"
        tooltip={<Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">New post (n)</Text>}
        onPress={() => openComposer()}
        class="mb-2 h-11 w-11 items-center justify-center rounded-full bg-primary hover:bg-primary/90 active:bg-primary/85"
      >
        <Icon name="pencil" size={20} color="#ffffff" />
      </View>
      <Each of={columns()} key={(c) => c.id}>
        {(c) => (
          <RailButton
            icon={KIND_ICONS[c().kind]}
            label={c().title}
            id={`rail-${c().id}`}
            badge={c().kind === "notifications" && unread() > 0}
            onPress={() => scrollToColumn(c().id)}
          />
        )}
      </Each>
      <AddColumnMenu trigger={<RailButton icon="plus" label="Add column" id="rail-add" />} />
      <View class="flex-1" />
      <RailButton icon="single" label="Classic layout" id="rail-classic" onPress={() => setLayout("classic")} />
      <RailButton icon="gear" label="Settings" id="rail-settings" onPress={() => push({ name: "settings" })} />
    </View>
  );
}

export function Deck() {
  let scroll: ScrollRef | undefined;
  effect(() => {
    const req = scrollRequest();
    if (req) untracked(() => scroll?.scrollTo({ x: offsetOf(req.id), animated: true }));
  });
  return (
    <View class="flex-1 flex-row bg-background" testID="deck">
      <Rail />
      <PageActive.Provider value={() => false}>
        <Scroll horizontal ref={(r) => (scroll = r)} class="flex-1 bg-secondary">
          <View class="h-full flex-row p-2 pr-0">
            <Each of={columns()} key={(c) => c.id}>
              {(c, i) => <DeckColumn col={c()} index={i()} count={columns().length} />}
            </Each>
            <View class="mr-2 h-full w-[56px] items-center pt-3">
              <AddColumnMenu trigger={<RailButton icon="plus" label="Add column" id="deck-add" />} />
            </View>
          </View>
        </Scroll>
      </PageActive.Provider>
    </View>
  );
}
