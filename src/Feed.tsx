// A paginated, pull-to-refresh feed on NSH's native recycling List, with a keyboard cursor on the desktops.
import { cleanup, context, effect, List, signal, Text, untracked, View, type JSX, type ListRef } from "nsh";
import { ErrorText, Spinner } from "./ui";
import { postedAt } from "./state";
import { isDesktop, isOmarchy } from "./look";
import { registerTarget } from "./keys";
import type * as T from "./types";

export interface Page<I> {
  items: I[];
  cursor?: string;
}

/** Whether the page holding a component is the one on screen (its tab's top page). */
export const PageActive = context<() => boolean>(() => true);

export function createPager<I>(load: (cursor?: string) => Promise<Page<I>>, key: (item: I) => string) {
  const items = signal<I[]>([]);
  const cursor = signal<string | undefined>(undefined);
  const loading = signal(false);
  const refreshing = signal(false);
  const error = signal<unknown>(null);
  const done = signal(false);
  let gen = 0;

  async function fetchPage(reset: boolean) {
    const my = reset ? ++gen : gen;
    loading.set(true);
    error.set(null);
    try {
      const page = await load(reset ? undefined : cursor());
      if (my !== gen) return;
      const seen = new Set(reset ? [] : items().map(key));
      const fresh = page.items.filter((i) => !seen.has(key(i)));
      items.set(reset ? fresh : [...items(), ...fresh]);
      cursor.set(page.cursor);
      done.set(!page.cursor || page.items.length === 0);
    } catch (e) {
      if (my === gen) error.set(e);
    } finally {
      if (my === gen) {
        loading.set(false);
        refreshing.set(false);
      }
    }
  }

  return {
    items,
    loading,
    refreshing,
    error,
    done,
    reload: () => fetchPage(true),
    refresh: () => {
      refreshing.set(true);
      return fetchPage(true);
    },
    more: () => {
      if (!loading() && !done() && !error()) fetchPage(false);
    },
  };
}

export type Pager<I> = ReturnType<typeof createPager<I>>;

export function PagedList<I>(props: {
  pager: Pager<I>;
  keyOf: (item: I) => string;
  header?: JSX.Element;
  emptyText?: string;
  testID?: string;
  /** Besides its page: whether this list is the one showing (a sub-tab). */
  visible?: () => boolean;
  onOpen?: (item: I) => void;
  postOf?: (item: I) => T.PostView | undefined;
  children: (item: () => I) => JSX.Element;
}) {
  const p = props.pager;
  const pageActive = PageActive();
  const selected = signal(-1);
  let list: ListRef | undefined;

  // First load, and again whenever the user posts.
  effect(() => {
    postedAt();
    untracked(() => {
      selected.set(-1);
      p.reload();
    });
  });

  if (isDesktop) {
    const move = (delta: number) => {
      const n = p.items().length;
      if (!n) return;
      const next = Math.max(0, Math.min(n - 1, selected() + delta));
      selected.set(next);
      list?.scrollToIndex({ index: next, animated: true, viewPosition: 0.3 });
      if (next >= n - 3) p.more();
    };
    const current = () => p.items()[selected()];
    cleanup(
      registerTarget({
        active: () => pageActive() && (props.visible?.() ?? true),
        move,
        open: () => {
          const item = current();
          if (item) props.onOpen?.(item);
        },
        post: () => {
          const item = current();
          return item && props.postOf?.(item);
        },
        refresh: () => {
          selected.set(-1);
          list?.scrollTo({ y: 0, animated: true });
          p.refresh();
        },
      }),
    );
  }

  return (
    <List
      ref={(r) => (list = r)}
      each={p.items()}
      testID={props.testID}
      keyExtractor={(i) => props.keyOf(i)}
      class="flex-1 bg-background"
      estimatedItemSize={160}
      refreshing={p.refreshing()}
      onRefresh={() => p.refresh()}
      onLoadMore={() => p.more()}
      header={props.header}
      empty={
        <If when={!p.loading() && !p.error()} else={<If when={p.error()} else={<Spinner />}>{() => <ErrorText error={p.error()} onRetry={p.reload} />}</If>}>
          <View class="items-center p-10">
            <Text class="text-muted-foreground">{props.emptyText ?? "Nothing here yet."}</Text>
          </View>
        </If>
      }
      footer={
        <If when={p.items().length > 0}>
          <If when={p.error()} else={<If when={p.loading()} else={<View class="h-24" />}><Spinner /></If>}>
            {() => <ErrorText error={p.error()} onRetry={p.more} />}
          </If>
        </If>
      }
    >
      {(item, index) => (
        <View
          classList={{
            // The keyboard cursor: Omarchy marks the chosen row as its menus do, with a bar in the accent.
            "border-l-2": isDesktop,
            "border-l-primary bg-muted": selected() === index() && isOmarchy(),
            "border-l-primary bg-muted/60": selected() === index() && !isOmarchy(),
            "border-l-transparent": selected() !== index(),
          }}
        >
          {props.children(item)}
        </View>
      )}
    </List>
  );
}
