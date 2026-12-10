// The account's preferences (app.bsky.actor.getPreferences / putPreferences), kept on the server as the
// official app keeps them: Home's pinned feeds, the Following feed's filters, thread sorting.
import { signal } from "nsh";
import * as api from "./api";
import type * as T from "./types";

export const FEED_VIEW = "app.bsky.actor.defs#feedViewPref";
export const THREAD_VIEW = "app.bsky.actor.defs#threadViewPref";
export const SAVED_FEEDS = "app.bsky.actor.defs#savedFeedsPrefV2";
export const MUTED_WORDS = "app.bsky.actor.defs#mutedWordsPref";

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

/** Changes one preference: the server takes the whole list, so it reads the list fresh, lets `edit` make the new
 *  value from the current one (undefined when there is none) and replaces only that, keeping the others (and those
 *  this app doesn't know) as they are. */
export async function editPreference<P extends T.Preference>($type: string, edit: (current: P | undefined) => P, feed?: string) {
  const { preferences: current } = await api.getPreferences();
  const pref = edit(current.find((p) => matches(p, $type, feed)) as P | undefined);
  const next = [...current.filter((p) => !matches(p, $type, feed)), pref];
  await api.putPreferences(next);
  preferences.set(next);
  loading = { did: api.session()!.did, promise: Promise.resolve(next) };
}

/** Writes one preference (see `editPreference`). */
export const putPreference = (pref: T.Preference) =>
  editPreference(pref.$type, () => pref, pref.$type === FEED_VIEW ? (pref.feed as string) : undefined);

// ---- saved and pinned feeds ----

/** Bumped when the saved feeds change: Home reads its tabs again. */
export const savedFeedsChanged = signal(0);

export interface SavedFeedsPref extends T.Preference {
  items: T.SavedFeed[];
}

export const savedFeeds = (): T.SavedFeed[] => preferenceOf<SavedFeedsPref>(preferences(), SAVED_FEEDS)?.items ?? [];
export const savedFeedOf = (value: string) => savedFeeds().find((i) => i.value === value && i.type !== "timeline");

const newId = () => Array.from({ length: 13 }, () => "234567abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 32)]).join("");

/** Saves a feed or list, pins it, unpins it or removes it (`state` null), keeping the other items as they are. */
export async function setSavedFeed(type: "feed" | "list", value: string, state: "pinned" | "saved" | null) {
  await editPreference<SavedFeedsPref>(SAVED_FEEDS, (cur) => {
    const items = cur?.items ?? [];
    const has = items.find((i) => i.value === value && i.type === type);
    const next = !state
      ? items.filter((i) => i !== has)
      : has
        ? items.map((i) => (i === has ? { ...i, pinned: state === "pinned" } : i))
        : [...items, { id: newId(), type, value, pinned: state === "pinned" }];
    return { ...cur, $type: SAVED_FEEDS, items: next };
  });
  savedFeedsChanged.update((n) => n + 1);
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

// ---- threads ----

export type ThreadSort = "hotness" | "oldest" | "newest" | "most-likes";
export const THREAD_SORTS: { id: ThreadSort; label: string }[] = [
  { id: "hotness", label: "Top replies first" },
  { id: "oldest", label: "Oldest replies first" },
  { id: "newest", label: "Newest replies first" },
  { id: "most-likes", label: "Most-liked replies first" },
];

export const threadSort = (): ThreadSort => {
  const sort = preferenceOf<T.Preference & { sort?: string }>(preferences(), THREAD_VIEW)?.sort;
  return THREAD_SORTS.some((s) => s.id === sort) ? (sort as ThreadSort) : "hotness";
};

/** Sibling replies in the user's order; "hotness" (and modes this app doesn't know) keep the server's. */
export function sortReplies<N extends { post: T.PostView }>(replies: N[], sort: ThreadSort): N[] {
  const time = (n: N) => new Date(n.post.record.createdAt).getTime() || 0;
  switch (sort) {
    case "oldest":
      return [...replies].sort((a, b) => time(a) - time(b));
    case "newest":
      return [...replies].sort((a, b) => time(b) - time(a));
    case "most-likes":
      return [...replies].sort((a, b) => (b.post.likeCount ?? 0) - (a.post.likeCount ?? 0));
    default:
      return replies;
  }
}

// ---- muted words ----

export interface MutedWord {
  id?: string;
  value: string;
  targets: ("content" | "tag")[];
  actorTarget?: "all" | "exclude-following";
  expiresAt?: string;
}

export const mutedWords = (): MutedWord[] =>
  (preferenceOf<T.Preference & { items?: MutedWord[] }>(preferences(), MUTED_WORDS)?.items ?? []).filter(
    (w) => !w.expiresAt || new Date(w.expiresAt).getTime() > Date.now(),
  );

/** Languages written without spaces between words: a muted word matches anywhere in the text. */
const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/;
const PUNCT = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;

/** Whether a post hits one of the muted words, as the official app (@atproto/api's `matchMuteWords`) decides:
 *  tags for every word; for "content" words, the text: a phrase or a no-spaces language anywhere, a word as a word. */
export function hitsMutedWord(p: T.PostView, words: MutedWord[], me?: string): boolean {
  if (!words.length || p.author.did === me) return false;
  const text = (p.record.text ?? "").toLowerCase();
  const tags = [
    ...((p.record as { tags?: string[] }).tags ?? []),
    ...(p.record.facets ?? []).flatMap((f) => f.features.flatMap((x) => (x.$type === "app.bsky.richtext.facet#tag" ? [x.tag] : []))),
  ].map((t) => t.toLowerCase());
  const tokens = text.split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (w.actorTarget === "exclude-following" && p.author.viewer?.following) continue;
    const word = w.value.toLowerCase().replace(/^#/, "");
    if (!word) continue;
    if (tags.includes(word)) return true;
    if (!w.targets.includes("content")) continue;
    if ([...word].length === 1 || NO_SPACES.test(word) || /[\s\p{P}]/u.test(word)) {
      if (text.includes(word)) return true;
      continue;
    }
    for (const t of tokens) if (t === word || t.replace(PUNCT, "") === word) return true;
  }
  return false;
}

/** A feed without the posts that hit a muted word (a repost of one, a reply to one, included). */
export function withoutMutedWords(items: T.FeedViewPost[], me?: string): T.FeedViewPost[] {
  const words = mutedWords();
  if (!words.length) return items;
  return items.filter((i) => {
    const parent = i.reply?.parent as T.PostView | undefined;
    return !hitsMutedWord(i.post, words, me) && !(parent && "author" in parent && hitsMutedWord(parent, words, me));
  });
}
