// A small AT Protocol / Bluesky XRPC client for NSH (fetch + nsh Storage).
// Replaces @atproto/api, which pulls in Node/DOM-only deps the NSH runtime does not have.
import { signal, Storage } from "nsh";
import type * as T from "./types";

export const PUBLIC_APPVIEW = "https://public.api.bsky.app";
export const DEFAULT_SERVICE = "https://bsky.social";
const SESSION_KEY = "bsky.session";

export const session = signal<T.Session | null>(null);
export const sessionReady = signal(false);

export class XrpcError extends Error {
  constructor(public status: number, public error: string, message: string) {
    super(message || error || `HTTP ${status}`);
  }
}

export async function restoreSession() {
  try {
    const raw = await Storage.getItem(SESSION_KEY);
    if (raw) session.set(JSON.parse(raw));
  } catch {
    // corrupt or missing: stay signed out
  } finally {
    sessionReady.set(true);
  }
}

async function saveSession(s: T.Session | null) {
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

async function raw<R>(
  method: "GET" | "POST",
  base: string,
  nsid: string,
  opts: { params?: Record<string, unknown>; body?: unknown; token?: string } = {},
): Promise<R> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${base}/xrpc/${nsid}${qs(opts.params)}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new XrpcError(res.status, data.error ?? "", data.message ?? "");
  return data as R;
}

let refreshing: Promise<void> | null = null;
async function refresh() {
  const s = session();
  if (!s) throw new XrpcError(401, "AuthRequired", "Not signed in");
  refreshing ??= raw<T.Session>("POST", s.service, "com.atproto.server.refreshSession", { token: s.refreshJwt })
    .then((next) => saveSession({ ...next, service: s.service }))
    .catch(async (e) => {
      await saveSession(null);
      throw e;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

/** Calls an XRPC method: signed in, through the user's PDS (which proxies app.bsky.* to the AppView); else the public AppView. */
export async function xrpc<R>(
  method: "GET" | "POST",
  nsid: string,
  opts: { params?: Record<string, unknown>; body?: unknown } = {},
): Promise<R> {
  const s = session();
  if (!s) return raw<R>(method, PUBLIC_APPVIEW, nsid, opts);
  try {
    return await raw<R>(method, s.service, nsid, { ...opts, token: s.accessJwt });
  } catch (e) {
    if (e instanceof XrpcError && (e.error === "ExpiredToken" || e.status === 401)) {
      await refresh();
      return raw<R>(method, session()!.service, nsid, { ...opts, token: session()!.accessJwt });
    }
    throw e;
  }
}

// ---- auth ----

export async function login(identifier: string, password: string, service = DEFAULT_SERVICE, authFactorToken?: string) {
  service = service.replace(/\/+$/, "");
  if (!/^https?:\/\//.test(service)) service = `https://${service}`;
  const s = await raw<T.Session>("POST", service, "com.atproto.server.createSession", {
    body: { identifier: identifier.trim().replace(/^@/, ""), password, authFactorToken },
  });
  await saveSession({ ...s, service });
}

export async function logout() {
  const s = session();
  if (s) raw("POST", s.service, "com.atproto.server.deleteSession", { token: s.refreshJwt }).catch(() => {});
  await saveSession(null);
}

// ---- reads ----

/** The "Discover" feed generator, readable without an account. */
export const DISCOVER_FEED = "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot";

export function getTimeline(cursor?: string) {
  if (!session()) return getFeed(DISCOVER_FEED, cursor);
  return xrpc<T.FeedPage>("GET", "app.bsky.feed.getTimeline", { params: { limit: 30, cursor } });
}
export const getFeed = (feed: string, cursor?: string) =>
  xrpc<T.FeedPage>("GET", "app.bsky.feed.getFeed", { params: { feed, limit: 30, cursor } });
export const getAuthorFeed = (actor: string, filter: string, cursor?: string) =>
  xrpc<T.FeedPage>("GET", "app.bsky.feed.getAuthorFeed", { params: { actor, filter, limit: 30, cursor } });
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
export const follow = (did: string) => createRecord("app.bsky.graph.follow", { subject: did });

export async function post(text: string, reply?: { root: T.StrongRef; parent: T.StrongRef }, quote?: T.StrongRef) {
  const facets = await detectFacets(text);
  const record: Record<string, unknown> = { text, langs: ["en"] };
  if (facets.length) record.facets = facets;
  if (reply) record.reply = reply;
  if (quote) record.embed = { $type: "app.bsky.embed.record", record: quote };
  return createRecord("app.bsky.feed.post", record);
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
