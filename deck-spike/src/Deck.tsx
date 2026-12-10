// The deck: a slim icon rail, then fixed-width columns in a horizontal Scroll, each a header and a recycling List.
import { effect, Image, List, Scroll, signal, Text, token, untracked, View, type ListRef, type ScrollRef } from "nsh";
import { Menu, MenuSeparator } from "nsh/base";
import { setColorScheme } from "nsh";
import { setTheme } from "nsh";
import { logo } from "./assets";
import type { Item } from "./data";
import { isOmarchy, look } from "./look";
import { omarchyTheme } from "./omarchy";
import { NotifCard, PostCard } from "./Post";
import { openComposer } from "./Composer";
import { ClassicShell } from "./Classic";
import {
  addColumn, columns, COLUMN_KINDS, cycleWidth, debug, deckMode, extraWindows, GUTTER, lastOpen, layoutPref, MAX_COLUMNS, moveColumn,
  narrow, newWindowPerClick, offsetOf, removeColumn, rowsFor, scrollRequest, setWidth, singleId, visibleFrom, WIDTH_KEYS, WIDTHS, DESKTOP_OS,
  type Column,
} from "./state";
import { Icon, IconButton, Item as MenuEntry, MENU_POPUP, MenuLabel } from "./ui";
import { windowSize } from "nsh";
import { windows } from "nsh/desktop";

const muted = () => String(token("muted-foreground"));

// ---------------- appearance ----------------
const SAMPLE_OMARCHY = { background: "#1a1b26", foreground: "#c0caf5", accent: "#7aa2f7", red: "#f7768e", green: "#9ece6a", magenta: "#bb9af7" };
export const appearance = signal<"app" | "omarchy">("app");
function chooseAppearance(a: "app" | "omarchy") {
  appearance.set(a);
  if (a === "omarchy") {
    setTheme(omarchyTheme(SAMPLE_OMARCHY, 8));
    look.set("omarchy");
  } else {
    setTheme(null);
    look.set("default");
  }
}
const scheme = signal<"system" | "light" | "dark">("system");
function chooseScheme(s: "system" | "light" | "dark") {
  scheme.set(s);
  setColorScheme(s);
}

// ---------------- column header ----------------
function ColumnHeader(props: { col: Column; index: number; count: number; refreshing: boolean; onRefresh: () => void }) {
  const c = () => props.col;
  return (
    <View class="h-[52px] flex-row items-center gap-2.5 border-b border-border bg-background px-3" testID={`header-${c().id}`}>
      <View class="h-8 w-8 items-center justify-center rounded-(--radius) bg-accent">
        <Icon name={c().icon} size={17} color={String(token("primary"))} />
      </View>
      <View class="min-w-0 flex-1">
        <Text class="line-clamp-1 text-[15px] font-bold leading-tight text-foreground">{c().title}</Text>
        <Text class="line-clamp-1 text-xs leading-tight text-muted-foreground">{c().subtitle}</Text>
      </View>
      <IconButton icon="refresh" label="Refresh" id={`refresh-${c().id}`} onPress={props.onRefresh} active={props.refreshing} />
      <IconButton icon="chevronLeft" label="Move left" id={`left-${c().id}`} disabled={props.index === 0} onPress={() => moveColumn(c().id, -1)} />
        <IconButton icon="chevronRight" label="Move right" id={`right-${c().id}`} disabled={props.index === props.count - 1} onPress={() => moveColumn(c().id, 1)} />
        <View
          role="button"
          accessibilityLabel={`Width ${c().width}`}
          testID={`width-${c().id}`}
          onPress={() => cycleWidth(c().id)}
          class="h-6 w-6 items-center justify-center rounded-(--radius) border border-border hover:bg-muted"
        >
          <Text class="text-[11px] font-bold text-muted-foreground">{c().width}</Text>
        </View>
      <Menu placement="bottom" align="end" popupClass={MENU_POPUP} trigger={<IconButton icon="dots" label="Column options" id={`menu-${c().id}`} />}>
        <MenuEntry icon="refresh" label="Refresh" onSelect={props.onRefresh} />
        <MenuEntry icon="chevronLeft" label="Move left" disabled={props.index === 0} onSelect={() => moveColumn(c().id, -1)} />
          <MenuEntry icon="chevronRight" label="Move right" disabled={props.index === props.count - 1} onSelect={() => moveColumn(c().id, 1)} />
          <MenuSeparator class="my-1 h-px bg-border" />
          <MenuLabel>Width</MenuLabel>
          <Each of={WIDTH_KEYS}>
            {(k) => <MenuEntry label={`${{ S: "Small", M: "Medium", L: "Large" }[k()]} · ${WIDTHS[k()]}pt`} checked={c().width === k()} onSelect={() => setWidth(c().id, k())} />}
          </Each>
        <MenuSeparator class="my-1 h-px bg-border" />
        <MenuEntry icon="trash" label="Remove column" destructive disabled={props.count <= 1} onSelect={() => removeColumn(c().id)} />
      </Menu>
    </View>
  );
}

// ---------------- one column ----------------
function ColumnBody(props: { col: Column; index: number; count: number }) {
  const c = () => props.col;
  const rows = () => rowsFor(props.col)() ?? [];
  const refreshing = signal(false);
  let list: ListRef | undefined;
  const refresh = () => {
    refreshing.set(true);
    list?.scrollToOffset({ offset: 0, animated: true });
    setTimeout(() => refreshing.set(false), 700);
  };
  return (
    <View class="flex-1 bg-background">
      <ColumnHeader col={c()} index={props.index} count={props.count} refreshing={refreshing()} onRefresh={refresh} />
      <List
        ref={(r) => (list = r)}
        each={rowsFor(c())() ?? []}
        keyExtractor={(i) => (i.kind === "post" ? i.post.key : i.notif.key)}
        estimatedItemSize={170}
        class="flex-1 bg-background"
        testID={`list-${c().id}`}
        footer={<View class="h-6" />}
      >
        {(item) => <Row item={item()} />}
      </List>
    </View>
  );
}

function Row(props: { item: Item }) {
  const it = () => props.item;
  return (
    <If when={it().kind === "post"} else={<NotifCard notif={(it() as Extract<Item, { kind: "notif" }>).notif} />}>
      <PostCard post={(it() as Extract<Item, { kind: "post" }>).post} testID={`row-${(it() as Extract<Item, { kind: "post" }>).post.key}`} />
    </If>
  );
}

/** A column card in the deck: rounded, bordered, on the deck's muted background. */
function DeckColumn(props: { col: Column; index: number; count: number }) {
  return (
    <View
      testID={`col-${props.col.id}`}
      class="h-full overflow-hidden rounded-(--radius-card) border border-border bg-background"
      style={{ width: WIDTHS[props.col.width], marginRight: GUTTER }}
    >
      <ColumnBody col={props.col} index={props.index} count={props.count} />
    </View>
  );
}

// ---------------- rail ----------------
function RailButton(props: { icon: Parameters<typeof Icon>[0]["name"]; label: string; active?: boolean; onPress?: () => void; id?: string; badge?: boolean; faint?: boolean }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      testID={props.id}
      onPress={props.onPress}
      tooltip={<Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">{props.label}</Text>}
      classList={{ "bg-accent": !!props.active }}
      class="h-10 w-10 items-center justify-center rounded-(--radius-card) hover:bg-muted active:bg-accent"
    >
      <Icon name={props.icon} size={21} color={String(token(props.active ? "primary" : "muted-foreground"))} />
      <If when={props.badge}>
        <View class="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
      </If>
    </View>
  );
}

function AddColumnMenu(props: { trigger: any }) {
  return (
    <Menu placement="right" align="end" popupClass={MENU_POPUP} trigger={props.trigger}>
      <MenuLabel>{`Add a column (${columns().length}/${MAX_COLUMNS})`}</MenuLabel>
      <Each of={COLUMN_KINDS}>
        {(k) => (
          <MenuEntry icon={k().icon} label={k().title === "Maya Okafor" ? "Profile" : k().type === "feed" ? "Custom feed" : k().type === "search" ? "Search" : k().title} hint={k().hint} disabled={columns().length >= MAX_COLUMNS} onSelect={() => addColumn(k().type)} />
        )}
      </Each>
    </Menu>
  );
}

function SettingsMenu(props: { trigger: any }) {
  return (
    <Menu placement="right" align="end" popupClass={MENU_POPUP} trigger={props.trigger}>
      <MenuLabel>Appearance</MenuLabel>
      <MenuEntry label="Bluesky default" checked={appearance() === "app"} keep onSelect={() => chooseAppearance("app")} />
      <MenuEntry label="Omarchy (sample palette)" checked={appearance() === "omarchy"} keep onSelect={() => chooseAppearance("omarchy")} />
      <MenuSeparator class="my-1 h-px bg-border" />
      <MenuLabel>Color scheme</MenuLabel>
      <MenuEntry label="System" checked={scheme() === "system"} keep onSelect={() => chooseScheme("system")} />
      <MenuEntry label="Light" checked={scheme() === "light"} keep onSelect={() => chooseScheme("light")} />
      <MenuEntry label="Dark" checked={scheme() === "dark"} keep onSelect={() => chooseScheme("dark")} />
      <MenuSeparator class="my-1 h-px bg-border" />
      <MenuEntry icon="single" label="Switch to classic layout" onSelect={() => layoutPref.set("classic")} />
      <MenuSeparator class="my-1 h-px bg-border" />
      <MenuLabel>Opening a post</MenuLabel>
      <MenuEntry label="Reuse one detail window" checked={!newWindowPerClick()} keep onSelect={() => newWindowPerClick.set(false)} />
      <MenuEntry label="Always open a new window" checked={newWindowPerClick()} keep onSelect={() => newWindowPerClick.set(true)} />
      <MenuSeparator class="my-1 h-px bg-border" />
      <MenuEntry icon="sliders" label="Show debug info" checked={debug()} keep onSelect={() => debug.update((v) => !v)} />
    </Menu>
  );
}

function Rail() {
  return (
    <View class="w-[60px] items-center gap-1 border-r border-border bg-background py-3" testID="rail">
      <Image src={logo} style={{ width: 28, height: 25 }} class="mb-3 mt-1" />
      <View
        role="button"
        accessibilityLabel="New post"
        testID="rail-compose"
        tooltip={<Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">New post (n)</Text>}
        onPress={() => openComposer()}
        class="mb-2 h-11 w-11 items-center justify-center rounded-full bg-primary shadow-md hover:bg-primary/90 active:bg-primary/85"
      >
        <Icon name="pencil" size={20} color="#ffffff" />
      </View>
      <Each of={columns()} key={(c) => c.id}>
        {(c) => (
          <RailButton
            icon={c().icon}
            label={`${c().title} · ${c().subtitle}`}
            id={`rail-${c().id}`}
            badge={c().type === "notifications"}
            active={columns().findIndex((x) => x.id === c().id) === visibleFrom()}
            onPress={() => scrollRequestTo(c().id)}
          />
        )}
      </Each>
      <AddColumnMenu trigger={<RailButton icon="plus" label="Add column" id="rail-add" />} />
      <View class="flex-1" />
      <SettingsMenu trigger={<RailButton icon="gear" label="Settings" id="rail-settings" />} />
    </View>
  );
}
function scrollRequestTo(id: string) {
  scrollRequest.set({ id, n: (scrollRequest()?.n ?? 0) + 1 });
}

// ---------------- debug strip ----------------
function DebugStrip() {
  return (
    <If when={debug()}>
      <View class="flex-row flex-wrap items-center gap-x-4 border-t border-border bg-muted px-3 py-1" testID="debug">
        <Text class="font-mono text-[11px] text-foreground">{`${Math.round(windowSize().width)}×${Math.round(windowSize().height)}pt`}</Text>
        <Text class="font-mono text-[11px] text-foreground">{`mode ${deckMode() ? "deck" : "single"}${narrow() ? " (narrow)" : ""} · threshold 900pt`}</Text>
        <Text class="font-mono text-[11px] text-foreground">{`look ${look()} · windows ${windows().map((w) => w.id).join(",")}${extraWindows().length ? ` (+${extraWindows().length})` : ""}`}</Text>
        <Text class="font-mono text-[11px] text-foreground">{`last open: ${lastOpen() || "–"}`}</Text>
      </View>
    </If>
  );
}

// ---------------- the deck ----------------
function Deck() {
  let scroll: ScrollRef | undefined;
  effect(() => {
    const req = scrollRequest();
    if (!req) return;
    untracked(() => scroll?.scrollTo({ x: offsetOf(req.id), animated: true }));
  });
  return (
    <Scroll
      horizontal
      ref={(r) => (scroll = r)}
      class="flex-1 bg-secondary"
      testID="deck"
      onScroll={(e) => {
        // The first column whose right edge is still on screen.
        let x = GUTTER;
        const off = e.offset.x;
        const cols = columns();
        let first = 0;
        for (let i = 0; i < cols.length; i++) {
          x += WIDTHS[cols[i].width] + GUTTER;
          if (x - 24 > off) {
            first = i;
            break;
          }
          first = i;
        }
        if (first !== visibleFrom()) visibleFrom.set(first);
      }}
    >
      <View class="h-full flex-row p-2 pr-0">
        <Each of={columns()} key={(c) => c.id}>
          {(c, i) => <DeckColumn col={c()} index={i()} count={columns().length} />}
        </Each>
        <View class="mr-2 h-full w-[56px] items-center justify-start pt-3">
          <AddColumnMenu trigger={<RailButton icon="plus" label="Add column" id="deck-add" />} />
        </View>
      </View>
    </Scroll>
  );
}

export function Shell() {
  return (
    <View class="flex-1 bg-background">
      <View class="flex-1 flex-row">
        <If when={deckMode()} else={<ClassicShell />}>
          <Rail />
          <Deck />
        </If>
      </View>
      <DebugStrip />
    </View>
  );
}
