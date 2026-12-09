// Server-side preferences the official app has screens for: the Following feed's filters, thread sorting.
import { resource, signal, Text, View, type JSX } from "nsh";
import { FEED_VIEW, homeFeedPref, loadPreferences, putPreference, type FeedViewPref } from "../prefs";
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
