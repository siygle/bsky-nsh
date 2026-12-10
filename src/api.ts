// A small AT Protocol / Bluesky XRPC client for NSH (fetch + nsh Storage).
// Replaces @atproto/api, which pulls in Node/DOM-only deps the NSH runtime does not have.
// Signed in, requests go to the account's PDS with a DPoP-bound OAuth token (src/oauth.ts).
import { signal, Storage } from "nsh";
import * as oauth from "./oauth";
import * as password from "./password";
import { contentLanguages, postLanguage, preferredLanguageOnly } from "./languages";
import type * as T from "./types";

export const PUBLIC_APPVIEW = "https://public.api.bsky.app";
export const DEFAULT_SERVICE = oauth.DEFAULT_SERVER;
const SESSION_KEY = "bsky.session";
/** A sign-in waiting for its browser callback, by its `state`. */
const PENDING_PREFIX = "bsky.oauth.pending.";
/** How long a sign-in waits for its callback. */
export const PENDING_TTL_MS = 10 * 60 * 1000;

export type Session = oauth.OAuthSession | password.PasswordSession;
export const session = signal<Session | null>(null);
export const sessionReady = signal(false);

export class XrpcError extends Error {
  constructor(public status: number, public error: string, message: string) {
    super(message || error || `HTTP ${status}`);
  }
}

/** OAuth and App Password sessions restore; an old app-password session (it has `accessJwt`) is discarded. */
function isOAuthSession(v: unknown): v is oauth.OAuthSession {
  const s = v as Partial<oauth.OAuthSession> & { accessJwt?: unknown } | null;
  return !!s && typeof s === "object" && !("accessJwt" in s) && typeof s.did === "string" && typeof s.pds === "string" &&
    typeof s.accessToken === "string" && typeof s.tokenEndpoint === "string" && !!s.dpop?.priv && !!s.dpop?.pub;
}

function isPasswordSession(v: unknown): v is password.PasswordSession {
  const s = v as Partial<password.PasswordSession> | null;
  return !!s && typeof s === "object" && s.kind === "password" && typeof s.did === "string" && typeof s.pds === "string" &&
    typeof s.accessToken === "string" && typeof s.refreshToken === "string";
}

let restored: Promise<void> | null = null;
export function restoreSession() {
  restored ??= (async () => {
    try {
      const raw = await Storage.getItem(SESSION_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (isOAuthSession(s) || isPasswordSession(s)) session.set(s);
        else await Storage.removeItem(SESSION_KEY);
      }
    } catch {
      // corrupt or missing: stay signed out
    } finally {
      await prunePending().catch(() => {});
      sessionReady.set(true);
    }
  })();
  return restored;
}

async function saveSession(s: Session | null) {
  session.set(s);
  if (s) await Storage.setItem(SESSION_KEY, JSON.stringify(s));
  else await Storage.removeItem(SESSION_KEY);
}

function qs(params?: Record<string, unknown>) {
  if (!params) return "";
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const vals = Array.isArray(v) ? v : [v];
    for (const one of vals) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(one))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

function parse<R>(status: number, ok: boolean, text: string): R {
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (ok) throw new XrpcError(status, "InvalidResponse", "The server sent something unreadable");
  }
  if (!ok) throw new XrpcError(status, String(data.error ?? ""), String(data.message ?? ""));
  return data as R;
}

/** An unauthenticated call (the public AppView). */
type CallOpts = {
  params?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
  /** A binary body sent as is (`uploadBlob`), instead of `body` as JSON. */
  raw?: { data: Uint8Array; type: string };
};

/** The request body and its content type: `raw` bytes, or `body` as JSON. */
function bodyOf(opts: CallOpts, headers: Record<string, string>) {
  if (opts.raw) {
    headers["Content-Type"] = opts.raw.type;
    return opts.raw.data;
  }
  if (opts.body === undefined) return undefined;
  headers["Content-Type"] = "application/json";
  return JSON.stringify(opts.body);
}

async function publicCall<R>(method: "GET" | "POST", nsid: string, opts: CallOpts = {}): Promise<R> {
  const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${PUBLIC_APPVIEW}/xrpc/${nsid}${qs(opts.params)}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return parse<R>(res.status, res.ok, await res.text());
}

/** One signed-in call to the session's PDS; keeps the nonce the PDS hands out. */
async function pdsCall(s: Session, method: "GET" | "POST", nsid: string, opts: CallOpts) {
  const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
  const body = bodyOf(opts, headers);
  if (s.kind === "password") return password.pdsRequest(s, method, `${s.pds}/xrpc/${nsid}${qs(opts.params)}`, { headers, body });
  const nonce = s.pdsNonce;
  const res = await oauth.pdsRequest(s, method, `${s.pds}/xrpc/${nsid}${qs(opts.params)}`, { headers, body });
  if (s.pdsNonce !== nonce && session() === s) await Storage.setItem(SESSION_KEY, JSON.stringify(s)).catch(() => {});
  return res;
}

let refreshing: Promise<void> | null = null;
/** Refreshes the session whose access token was `stale`, once: refresh tokens are single use, so concurrent
 *  callers share one refresh, and a caller whose token was already replaced just retries. */
async function refresh(stale: string) {
  const s = session();
  if (!s) throw new XrpcError(401, "AuthRequired", "Not signed in");
  if (refreshing) return refreshing;
  if (s.accessToken !== stale) return;
  refreshing = (s.kind === "password" ? password.refreshSession(s) : oauth.refreshSession(s))
    .then((next) => saveSession(next))
    .catch(async (e) => {
      if (oauth.endsSession(e)) await saveSession(null);
      throw e;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

/** Calls an XRPC method: signed in, through the user's PDS (which proxies app.bsky.* to the AppView); else the public AppView. */
export async function xrpc<R>(method: "GET" | "POST", nsid: string, opts: CallOpts = {}): Promise<R> {
  if (refreshing) await refreshing.catch(() => {});
  let s = session();
  if (!s) return publicCall<R>(method, nsid, opts);
  let res = await pdsCall(s, method, nsid, opts);
  if (res.needsRefresh) {
    try {
      await refresh(s.accessToken);
    } catch (e) {
      throw new XrpcError(401, "AuthRequired", oauth.endsSession(e) ? "Your session ended. Sign in again." : (e as Error).message);
    }
    s = session();
    if (!s) throw new XrpcError(401, "AuthRequired", "Your session ended. Sign in again.");
    res = await pdsCall(s, method, nsid, opts);
    if (res.needsRefresh) throw new XrpcError(401, "AuthRequired", "The server didn't accept the new sign-in");
  }
  return parse<R>(res.status, res.ok, res.text);
}

// ---- auth (OAuth: the user signs in on their server's page in the browser) ----

/** The sign-in waiting for the browser, by its state; null when none. */
export const waitingFor = signal<string | null>(null);
/** Why the last sign-in failed, for the sign-in screen. */
export const signInError = signal<string | null>(null);

const pendingKey = (state: string) => PENDING_PREFIX + state;

async function prunePending() {
  for (const key of await Storage.keys()) {
    if (!key.startsWith(PENDING_PREFIX)) continue;
    try {
      const p = JSON.parse((await Storage.getItem(key)) ?? "") as oauth.PendingSignIn;
      if (Date.now() - p.createdAt <= PENDING_TTL_MS) continue;
    } catch {
      // unreadable: drop it
    }
    await Storage.removeItem(key);
  }
}

/** Starts a sign-in (`input`: a handle, DID, server URL, or empty for bsky.social) and keeps it for the callback.
 *  Returns the URL of the server's sign-in page, for the browser. */
/** Waited for before a sign-in starts: the stored OAuth client choice (`state.ts`, set by the app at start). */
let beforeSignIn: () => Promise<void> = async () => {};
export function setBeforeSignIn(fn: () => Promise<void>) {
  beforeSignIn = fn;
}

export async function startSignIn(input: string): Promise<string> {
  signInError.set(null);
  await beforeSignIn();
  const pending = await oauth.beginSignIn(input);
  await Storage.setItem(pendingKey(pending.state), JSON.stringify(pending));
  waitingFor.set(pending.state);
  return pending.authorizeUrl;
}

export async function cancelSignIn() {
  const state = waitingFor();
  waitingFor.set(null);
  if (state) await Storage.removeItem(pendingKey(state));
}

/** Takes a link that opened the app. Returns true when it completed a sign-in. Links are untrusted input:
 *  anything that isn't the callback of a sign-in this app started (and that hasn't expired) is ignored. */
export async function handleCallback(url: string): Promise<boolean> {
  if (!oauth.isCallback(url)) return false;
  const state = oauth.callbackState(url);
  if (!state) return false;
  await restoreSession();
  const raw = await Storage.getItem(pendingKey(state));
  if (!raw) return false;
  // One use: a replayed link finds nothing.
  await Storage.removeItem(pendingKey(state));
  if (waitingFor() === state) waitingFor.set(null);
  try {
    const pending = JSON.parse(raw) as oauth.PendingSignIn;
    if (Date.now() - pending.createdAt > PENDING_TTL_MS) throw new oauth.OAuthError("expired", "That sign-in took too long. Try again.");
    await saveSession(await oauth.finishSignIn(pending, url));
    signInError.set(null);
    return true;
  } catch (e) {
    signInError.set((e as Error).message);
    return false;
  }
}

/** App Password sign-in. Resolves to true when signed in. `needsCode` is set when the account wants the code it
 *  emailed: call again with it. */
export const needsCode = signal(false);
export async function signInWithPassword(identifier: string, appPassword: string, code?: string): Promise<boolean> {
  signInError.set(null);
  try {
    await saveSession(await password.createSession(identifier, appPassword, code));
    needsCode.set(false);
    return true;
  } catch (e) {
    if (e instanceof oauth.OAuthError && e.code === "AuthFactorTokenRequired") needsCode.set(true);
    signInError.set((e as Error).message);
    return false;
  }
}

/** The localhost development client: the browser ends on a loopback address nothing serves, so the user pastes
 *  the address (or just its query) here. Only the sign-in this app is waiting for is accepted. */
export async function completePastedCallback(text: string): Promise<boolean> {
  const state = waitingFor();
  if (!state || !oauth.isLoopbackClient()) return false;
  let q: URLSearchParams;
  try {
    const t = text.trim();
    // The pasted address itself must be the loopback callback (any port); only its query is kept.
    if (!oauth.isCallback(t.startsWith("?") ? `${oauth.LOOPBACK_REDIRECT_URI}${t}` : t)) throw new Error();
    q = new URL(t.startsWith("?") ? `${oauth.LOOPBACK_REDIRECT_URI}${t}` : t).searchParams;
  } catch {
    signInError.set("Paste the address the browser ended on (http://127.0.0.1/callback?…).");
    return false;
  }
  if (!q.get("state")) {
    signInError.set("That isn't a sign-in link: it has no state.");
    return false;
  }
  // Another attempt's link leaves this sign-in waiting.
  if (q.get("state") !== state) {
    signInError.set("That sign-in link is from another attempt");
    return false;
  }
  signInError.set(null);
  return handleCallback(`${oauth.LOOPBACK_REDIRECT_URI}?${q.toString()}`);
}

export async function logout() {
  const s = session();
  if (s) (s.kind === "password" ? password.deleteSession(s) : oauth.revoke(s)).catch(() => {});
  await saveSession(null);
}

// ---- reads ----

/** The "Discover" feed generator, readable without an account. */
export const DISCOVER_FEED = "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot";

export function getTimeline(cursor?: string) {
  if (!session()) return getFeed(DISCOVER_FEED, cursor);
  return xrpc<T.FeedPage>("GET", "app.bsky.feed.getTimeline", { params: { limit: 30, cursor } });
}
/** A custom feed, asked for in the user's languages (the generator may use them) and filtered by them. */
export async function getFeed(feed: string, cursor?: string): Promise<T.FeedPage> {
  const langs = contentLanguages();
  const page = await xrpc<T.FeedPage>("GET", "app.bsky.feed.getFeed", {
    params: { feed, limit: 30, cursor },
    headers: { "Accept-Language": langs.join(",") },
  });
  return { ...page, feed: preferredLanguageOnly(page.feed, langs) };
}
/** An account's posts; `includePins` puts its pinned post first (`reasonPin`). */
export const getAuthorFeed = (actor: string, filter: string, cursor?: string, includePins = false) =>
  xrpc<T.FeedPage>("GET", "app.bsky.feed.getAuthorFeed", {
    params: { actor, filter, limit: 30, cursor, includePins: includePins || undefined },
  });
export const getActorLikes = (actor: string, cursor?: string) =>
  xrpc<T.FeedPage>("GET", "app.bsky.feed.getActorLikes", { params: { actor, limit: 30, cursor } });
export const getPostThread = (uri: string) =>
  xrpc<{ thread: T.ThreadNode }>("GET", "app.bsky.feed.getPostThread", { params: { uri, depth: 6, parentHeight: 20 } });
export const getProfile = (actor: string) => xrpc<T.ProfileDetailed>("GET", "app.bsky.actor.getProfile", { params: { actor } });
export const listNotifications = (cursor?: string) =>
  xrpc<T.NotificationPage>("GET", "app.bsky.notification.listNotifications", { params: { limit: 40, cursor } });
export const updateSeen = () =>
  xrpc("POST", "app.bsky.notification.updateSeen", { body: { seenAt: new Date().toISOString() } });
export const getUnreadCount = () => xrpc<{ count: number }>("GET", "app.bsky.notification.getUnreadCount");
export const getPosts = (uris: string[]) => xrpc<{ posts: T.PostView[] }>("GET", "app.bsky.feed.getPosts", { params: { uris } });
export const searchActors = (q: string, cursor?: string) =>
  xrpc<{ actors: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.actor.searchActors", { params: { q, limit: 25, cursor } });
export const searchPosts = (q: string, cursor?: string) =>
  xrpc<{ posts: T.PostView[]; cursor?: string }>("GET", "app.bsky.feed.searchPosts", { params: { q, limit: 25, cursor } });
export const getFollowers = (actor: string, cursor?: string) =>
  xrpc<{ followers: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.graph.getFollowers", { params: { actor, limit: 50, cursor } });
export const getFollows = (actor: string, cursor?: string) =>
  xrpc<{ follows: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.graph.getFollows", { params: { actor, limit: 50, cursor } });
export const getLikes = (uri: string, cursor?: string) =>
  xrpc<{ likes: { actor: T.ProfileView }[]; cursor?: string }>("GET", "app.bsky.feed.getLikes", { params: { uri, limit: 50, cursor } });
export const getRepostedBy = (uri: string, cursor?: string) =>
  xrpc<{ repostedBy: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.feed.getRepostedBy", { params: { uri, limit: 50, cursor } });
export const getQuotes = (uri: string, cursor?: string) =>
  xrpc<{ posts: T.PostView[]; cursor?: string }>("GET", "app.bsky.feed.getQuotes", { params: { uri, limit: 30, cursor } });
export const getMutes = (cursor?: string) =>
  xrpc<{ mutes: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.graph.getMutes", { params: { limit: 50, cursor } });
export const getBlocks = (cursor?: string) =>
  xrpc<{ blocks: T.ProfileView[]; cursor?: string }>("GET", "app.bsky.graph.getBlocks", { params: { limit: 50, cursor } });
export const getBookmarks = (cursor?: string) =>
  xrpc<{ bookmarks: T.BookmarkView[]; cursor?: string }>("GET", "app.bsky.bookmark.getBookmarks", { params: { limit: 50, cursor } });
export const putPreferences = (preferences: T.Preference[]) => (requireDid(), xrpc("POST", "app.bsky.actor.putPreferences", { body: { preferences } }));
export const getPreferences = () => xrpc<{ preferences: T.Preference[] }>("GET", "app.bsky.actor.getPreferences");
export const getFeedGenerators = (feeds: string[]) =>
  xrpc<{ feeds: T.GeneratorView[] }>("GET", "app.bsky.feed.getFeedGenerators", { params: { feeds } });
/** A list's posts, newest first: a pinned list's Home feed. */
export const getListFeed = (list: string, cursor?: string) =>
  xrpc<T.FeedPage>("GET", "app.bsky.feed.getListFeed", { params: { list, limit: 30, cursor } });
export const getList = (list: string) =>
  xrpc<{ list: T.ListView }>("GET", "app.bsky.graph.getList", { params: { list, limit: 1 } });
/** The lists an account has made. */
export const getActorLists = (actor: string, cursor?: string) =>
  xrpc<{ lists: T.ListView[]; cursor?: string }>("GET", "app.bsky.graph.getLists", { params: { actor, limit: 30, cursor } });
/** The accounts on a list. */
export const getListMembers = (list: string, cursor?: string) =>
  xrpc<{ items: { subject: T.ProfileView }[]; cursor?: string }>("GET", "app.bsky.graph.getList", { params: { list, limit: 30, cursor } });
export const getFeedGenerator = (feed: string) =>
  xrpc<{ view: T.GeneratorView }>("GET", "app.bsky.feed.getFeedGenerator", { params: { feed } });
export const getSuggestedFeeds = (cursor?: string) =>
  xrpc<{ feeds: T.GeneratorView[]; cursor?: string }>("GET", "app.bsky.feed.getSuggestedFeeds", { params: { limit: 25, cursor } });
export const resolveHandle = (handle: string) =>
  xrpc<{ did: string }>("GET", "com.atproto.identity.resolveHandle", { params: { handle } });

// ---- writes ----

function requireDid() {
  const s = session();
  if (!s) throw new XrpcError(401, "AuthRequired", "Sign in to do that");
  return s.did;
}

export function createRecord(collection: string, record: Record<string, unknown>) {
  const repo = requireDid();
  return xrpc<{ uri: string; cid: string }>("POST", "com.atproto.repo.createRecord", {
    body: { repo, collection, record: { $type: collection, createdAt: new Date().toISOString(), ...record } },
  });
}

export function deleteRecord(uri: string) {
  const repo = requireDid();
  const { collection, rkey } = parseAtUri(uri);
  return xrpc("POST", "com.atproto.repo.deleteRecord", { body: { repo, collection, rkey } });
}

export const like = (p: T.PostView) => createRecord("app.bsky.feed.like", { subject: { uri: p.uri, cid: p.cid } });
export const repost = (p: T.PostView) => createRecord("app.bsky.feed.repost", { subject: { uri: p.uri, cid: p.cid } });
export const likeFeed = (g: T.GeneratorView) => createRecord("app.bsky.feed.like", { subject: { uri: g.uri, cid: g.cid } });
export const follow = (did: string) => createRecord("app.bsky.graph.follow", { subject: did });
/** Bookmarks are private, kept by the AppView. */
export const bookmark = (p: T.PostView) => (requireDid(), xrpc("POST", "app.bsky.bookmark.createBookmark", { body: { uri: p.uri, cid: p.cid } }));
export const unbookmark = (p: T.PostView) => (requireDid(), xrpc("POST", "app.bsky.bookmark.deleteBookmark", { body: { uri: p.uri } }));
/** A block is a public record; muting is private, kept by the AppView. */
export const block = (did: string) => createRecord("app.bsky.graph.block", { subject: did });
export const mute = (actor: string) => (requireDid(), xrpc("POST", "app.bsky.graph.muteActor", { body: { actor } }));
export const unmute = (actor: string) => (requireDid(), xrpc("POST", "app.bsky.graph.unmuteActor", { body: { actor } }));

/** Uploads an image (or other media) to the account's PDS; the blob ref goes in a record, which keeps it. */
export function uploadBlob(data: Uint8Array, type: string) {
  requireDid();
  return xrpc<{ blob: T.BlobRef }>("POST", "com.atproto.repo.uploadBlob", { raw: { data, type } });
}

/** An image to post: its bytes (at most 1 MB, as the lexicon allows), alt text and size in pixels. */
export interface PostImage {
  data: Uint8Array;
  type: string;
  alt: string;
  width?: number;
  height?: number;
}

export async function post(
  text: string,
  reply?: { root: T.StrongRef; parent: T.StrongRef },
  quote?: T.StrongRef,
  images: PostImage[] = [],
) {
  const facets = await detectFacets(text);
  const record: Record<string, unknown> = { text, langs: [postLanguage()] };
  if (facets.length) record.facets = facets;
  if (reply) record.reply = reply;
  // One at a time: the PDS's nonce and a refresh are shared by the calls.
  const uploaded = [];
  for (const i of images) {
    const { blob } = await uploadBlob(i.data, i.type);
    uploaded.push({ image: blob, alt: i.alt, ...(i.width && i.height ? { aspectRatio: { width: i.width, height: i.height } } : {}) });
  }
  const media = uploaded.length ? { $type: "app.bsky.embed.images", images: uploaded } : undefined;
  if (quote && media) record.embed = { $type: "app.bsky.embed.recordWithMedia", record: { $type: "app.bsky.embed.record", record: quote }, media };
  else if (quote) record.embed = { $type: "app.bsky.embed.record", record: quote };
  else if (media) record.embed = media;
  return createRecord("app.bsky.feed.post", record);
}

/** Sets the account's display name and bio, keeping the rest of its profile record (avatar, banner, pins…).
 *  `swapRecord` makes it fail rather than overwrite a change made elsewhere in between. */
export async function updateProfile(edit: { displayName: string; description: string }) {
  const repo = requireDid();
  const collection = "app.bsky.actor.profile";
  let cur: { cid?: string; value: Record<string, unknown> } = { value: {} };
  try {
    cur = await xrpc("GET", "com.atproto.repo.getRecord", { params: { repo, collection, rkey: "self" } });
  } catch (e) {
    // No profile record yet: make one.
    if (!(e instanceof XrpcError && (e.error === "RecordNotFound" || e.status === 400))) throw e;
  }
  const record: Record<string, unknown> = { ...cur.value, $type: collection, displayName: edit.displayName, description: edit.description };
  if (!edit.displayName) delete record.displayName;
  if (!edit.description) delete record.description;
  await xrpc("POST", "com.atproto.repo.putRecord", { body: { repo, collection, rkey: "self", record, swapRecord: cur.cid ?? null } });
}

// ---- rich text ----

const enc = new TextEncoder();
const byteLen = (s: string) => enc.encode(s).length;

/** Mentions, links and hashtags as facets, with UTF-8 byte offsets as the lexicon wants. */
export async function detectFacets(text: string): Promise<T.Facet[]> {
  const facets: T.Facet[] = [];
  const add = (start: number, match: string, feature: T.FacetFeature) => {
    const byteStart = byteLen(text.slice(0, start));
    facets.push({ index: { byteStart, byteEnd: byteStart + byteLen(match) }, features: [feature] });
  };
  for (const m of text.matchAll(/(^|\s)(@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,}))/g)) {
    try {
      const { did } = await resolveHandle(m[3]);
      add(m.index! + m[1].length, m[2], { $type: "app.bsky.richtext.facet#mention", did });
    } catch {
      // unknown handle: leave as text
    }
  }
  for (const m of text.matchAll(/(^|\s)(https?:\/\/[^\s]+?)(?=[.,;:!?)]*(\s|$))/g)) {
    add(m.index! + m[1].length, m[2], { $type: "app.bsky.richtext.facet#link", uri: m[2] });
  }
  for (const m of text.matchAll(/(^|\s)(#([^\s#.,!?;:]+))/g)) {
    add(m.index! + m[1].length, m[2], { $type: "app.bsky.richtext.facet#tag", tag: m[3] });
  }
  return facets;
}

export type Segment = { text: string; feature?: T.FacetFeature };

/** Splits text into plain and faceted runs (facets index UTF-8 bytes). */
export function segments(text: string, facets?: T.Facet[]): Segment[] {
  if (!facets?.length) return [{ text }];
  const bytes = enc.encode(text);
  const dec = new TextDecoder();
  const sorted = [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart);
  const out: Segment[] = [];
  let at = 0;
  for (const f of sorted) {
    const { byteStart, byteEnd } = f.index;
    if (byteStart < at || byteEnd > bytes.length || byteEnd <= byteStart) continue;
    if (byteStart > at) out.push({ text: dec.decode(bytes.slice(at, byteStart)) });
    out.push({ text: dec.decode(bytes.slice(byteStart, byteEnd)), feature: f.features[0] });
    at = byteEnd;
  }
  if (at < bytes.length) out.push({ text: dec.decode(bytes.slice(at)) });
  return out;
}

// ---- utils ----

export function parseAtUri(uri: string) {
  const [, , repo, collection, rkey] = uri.split("/");
  return { repo, collection, rkey };
}

export function webUrl(p: T.PostView) {
  return `https://bsky.app/profile/${p.author.handle}/post/${parseAtUri(p.uri).rkey}`;
}

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

export function compact(n?: number) {
  if (!n) return "";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
