// The account's preferences (app.bsky.actor.getPreferences / putPreferences), kept on the server as the
// official app keeps them: Home's pinned feeds, the Following feed's filters, thread sorting.
import { signal } from "nsh";
import * as api from "./api";
import type * as T from "./types";

export const FEED_VIEW = "app.bsky.actor.defs#feedViewPref";
export const THREAD_VIEW = "app.bsky.actor.defs#threadViewPref";
export const SAVED_FEEDS = "app.bsky.actor.defs#savedFeedsPrefV2";

/** The preferences as last read or written, for the signed-in account; null before they load. */
export const preferences = signal<T.Preference[] | null>(null);
let loading: { did: string; promise: Promise<T.Preference[]> } | null = null;

/** The account's preferences, read once per account (and again after `putPreference`). */
export function loadPreferences(): Promise<T.Preference[]> {
  const did = api.session()?.did;
  if (!did) return Promise.resolve([]);
  if (loading?.did !== did) {
    const promise = api.getPreferences().then((r) => {
      if (api.session()?.did === did) preferences.set(r.preferences);
      return r.preferences;
    });
    loading = { did, promise };
    promise.catch(() => {
      if (loading?.promise === promise) loading = null;
    });
  }
  return loading.promise;
}

const matches = (p: T.Preference, $type: string, feed?: string) => p.$type === $type && (feed === undefined || p.feed === feed);

/** One preference, by type (and for `feedViewPref`, by feed). */
export function preferenceOf<P extends T.Preference>(list: T.Preference[] | null, $type: string, feed?: string): P | undefined {
  return list?.find((p) => matches(p, $type, feed)) as P | undefined;
}

/** Writes one preference: the server takes the whole list, so it reads the list fresh and replaces only this one,
 *  keeping the others (and those this app doesn't know) as they are. */
export async function putPreference(pref: T.Preference) {
  const feed = pref.$type === FEED_VIEW ? (pref.feed as string) : undefined;
  const { preferences: current } = await api.getPreferences();
  const next = [...current.filter((p) => !matches(p, pref.$type, feed)), pref];
  await api.putPreferences(next);
  preferences.set(next);
  loading = { did: api.session()!.did, promise: Promise.resolve(next) };
}

// ---- the Following feed ----

export interface FeedViewPref extends T.Preference {
  feed: string;
  hideReplies?: boolean;
  hideRepliesByUnfollowed?: boolean;
  hideReposts?: boolean;
  hideQuotePosts?: boolean;
}

export const homeFeedPref = () =>
  preferenceOf<FeedViewPref>(preferences(), FEED_VIEW, "home") ?? { $type: FEED_VIEW, feed: "home" };

const isQuote = (p: T.PostView) =>
  p.embed?.$type === "app.bsky.embed.record#view" || p.embed?.$type === "app.bsky.embed.recordWithMedia#view";

/** The Following feed with the user's filters, as the official app applies them (on the client). */
export function tuneTimeline(items: T.FeedViewPost[], pref: FeedViewPref, me?: string): T.FeedViewPost[] {
  return items.filter((i) => {
    const repost = i.reason?.$type === "app.bsky.feed.defs#reasonRepost";
    if (repost) return !pref.hideReposts;
    if (pref.hideQuotePosts && isQuote(i.post)) return false;
    if (i.post.record.reply) {
      if (pref.hideReplies) return false;
      // Default on: replies only when the user follows who they reply to (or wrote them, or it's their own thread).
      if (pref.hideRepliesByUnfollowed !== false && i.post.author.did !== me) {
        const parent = i.reply?.parent as T.PostView | undefined;
        const to = parent && "author" in parent ? parent.author : undefined;
        if (!to || (to.did !== me && !to.viewer?.following)) return false;
      }
    }
    return true;
  });
}
