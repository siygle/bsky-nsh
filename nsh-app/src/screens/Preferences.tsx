// Server-side preferences the official app has screens for: the Following feed's filters, thread sorting.
import { resource, signal, Text, View, type JSX } from "nsh";
import { FEED_VIEW, homeFeedPref, loadPreferences, putPreference, THREAD_SORTS, THREAD_VIEW, threadSort, type FeedViewPref, type ThreadSort } from "../prefs";
import { pressCls, ripple } from "../look";
import { postedAt, showToast } from "../state";
import { ErrorText, Spinner, ToggleRow } from "../ui";

/** Shows `children` once the preferences load. */
function WithPreferences(props: { children: () => JSX.Element }) {
  const prefs = resource(() => loadPreferences());
  return (
    <View class="flex-1 bg-background">
      <If when={prefs.error()}>{() => <ErrorText error={prefs.error()} onRetry={() => prefs.refetch()} />}</If>
      <If when={prefs()} else={<If when={!prefs.error()}><Spinner /></If>}>
        {() => props.children()}
      </If>
    </View>
  );
}

/** Saves one change, showing it at once and undoing it if the server refuses. */
async function save(apply: () => Promise<void>, undo: () => void) {
  try {
    await apply();
    postedAt.set(Date.now()); // feeds load again with the new preferences
  } catch (e) {
    undo();
    showToast((e as Error).message);
  }
}

export function FollowingFeedPrefs() {
  return (
    <WithPreferences>
      {() => {
        const pref = signal<FeedViewPref>({ ...homeFeedPref() });
        const set = (patch: Partial<FeedViewPref>) => {
          const before = pref();
          const next = { ...before, ...patch, $type: FEED_VIEW, feed: "home" };
          pref.set(next);
          save(() => putPreference(next), () => pref.set(before));
        };
        return (
          <View>
            <Text class="px-4 pb-2 pt-4 text-sm text-muted-foreground">Fine-tune what you see in your Following feed.</Text>
            <ToggleRow label="Show replies" checked={!pref().hideReplies} onChange={(on) => set({ hideReplies: !on })} />
            <ToggleRow
              label="Only replies to people you follow"
              checked={pref().hideRepliesByUnfollowed !== false}
              disabled={!!pref().hideReplies}
              onChange={(on) => set({ hideRepliesByUnfollowed: on })}
            />
            <ToggleRow label="Show reposts" checked={!pref().hideReposts} onChange={(on) => set({ hideReposts: !on })} />
            <ToggleRow label="Show quote posts" checked={!pref().hideQuotePosts} onChange={(on) => set({ hideQuotePosts: !on })} />
          </View>
        );
      }}
    </WithPreferences>
  );
}

export function ThreadPrefs() {
  return (
    <WithPreferences>
      {() => {
        const sort = signal<ThreadSort>(threadSort());
        const choose = (next: ThreadSort) => {
          const before = sort();
          if (next === before) return;
          sort.set(next);
          save(() => putPreference({ $type: THREAD_VIEW, sort: next }), () => sort.set(before));
        };
        return (
          <View>
            <Text class="px-4 pb-2 pt-4 text-sm text-muted-foreground">Sort replies</Text>
            <Each of={THREAD_SORTS} key={(s) => s.id}>
              {(s) => (
                <View
                  role="radio"
                  accessibilityLabel={s().label}
                  accessibilityState={{ checked: sort() === s().id }}
                  onPress={() => choose(s().id)}
                  android={ripple()}
                  class={`flex-row items-center border-b border-border px-4 py-4 ${pressCls()}`}
                >
                  <Text class="flex-1 text-base text-foreground">{s().label}</Text>
                  <If when={sort() === s().id}>
                    <Text class="text-base font-bold text-primary">✓</Text>
                  </If>
                </View>
              )}
            </Each>
          </View>
        );
      }}
    </WithPreferences>
  );
}
