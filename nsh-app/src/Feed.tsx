// A paginated, pull-to-refresh feed on NSH's native recycling List.
import { effect, List, signal, untracked, View, Text, type JSX } from "nsh";
import { ErrorText, Spinner } from "./ui";
import { postedAt } from "./state";

export interface Page<T> {
  items: T[];
  cursor?: string;
}

export function createPager<T>(load: (cursor?: string) => Promise<Page<T>>, key: (item: T) => string) {
  const items = signal<T[]>([]);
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

export type Pager<T> = ReturnType<typeof createPager<T>>;

export function PagedList<T>(props: {
  pager: Pager<T>;
  keyOf: (item: T) => string;
  header?: JSX.Element;
  emptyText?: string;
  testID?: string;
  children: (item: () => T) => JSX.Element;
}) {
  const p = props.pager;
  // First load, and again whenever the user posts.
  effect(() => {
    postedAt();
    untracked(() => p.reload());
  });
  return (
    <List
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
      {(item) => props.children(item)}
    </List>
  );
}
