// AT Protocol OAuth for a public native client (https://atproto.com/specs/oauth):
// identity resolution and verification, server metadata, PAR, PKCE (S256), DPoP (ES256)
// with server nonces, the custom-scheme callback, token refresh and revocation.
// No password ever reaches the app: the user signs in on their server's page in the browser.

/** Production: the client metadata hosted on GitHub Pages (branch `gh-pages`). If another host is used later,
 *  change this URL, `CALLBACK_SCHEME` and `oauth/oauth-client-metadata.json` together. */
export const PRODUCTION_CLIENT_ID = "https://siygle.github.io/bsky-nsh/oauth-client-metadata.json";
export type OAuthClientKind = "production" | "localhost";
/** The one switch for the OAuth client. `"production"` (default): `PRODUCTION_CLIENT_ID` with the custom-scheme
 *  callback. `"localhost"`: the spec's localhost development client, whose client_id carries its redirect and
 *  scope, so no metadata is fetched; its loopback callback reaches no app, so the user pastes it (see Login). */
const DEFAULT_OAUTH_CLIENT: OAuthClientKind = "production";
export let OAUTH_CLIENT: OAuthClientKind = DEFAULT_OAUTH_CLIENT;
export function setOAuthClient(kind: OAuthClientKind) {
  OAUTH_CLIENT = kind;
}
/** A native client's scheme is its client_id's host, reversed (siygle.github.io). */
export const CALLBACK_SCHEME = "io.github.siygle";
export const REDIRECT_URI = `${CALLBACK_SCHEME}:/callback`;
/** `transition:generic` is what an app password allowed (no DMs, no account settings). */
export const SCOPE = "atproto transition:generic";
/** The localhost client's redirect: a loopback IP (never `localhost`), no port (ports aren't matched), a path. */
export const LOOPBACK_REDIRECT_URI = "http://127.0.0.1/callback";
/** `http://localhost?redirect_uri=<loopback>&scope=<scopes>`, as the spec's "Localhost Client Development" builds it. */
export const localhostClientId = (redirect = LOOPBACK_REDIRECT_URI, scope = SCOPE) =>
  `http://localhost?${new URLSearchParams({ redirect_uri: redirect, scope }).toString().replace(/\+/g, "%20")}`;

export interface ClientConfig {
  clientId: string;
  redirectUri: string;
  /** Where the callback comes from: the OS (custom scheme) or the user pasting the browser's address (loopback). */
  callback: "scheme" | "paste";
}
/** Sessions and sign-ins from before the localhost client carry no client: they used this one. */
const LEGACY_CLIENT_ID = PRODUCTION_CLIENT_ID;

export const PRODUCTION_CLIENT: ClientConfig = { clientId: PRODUCTION_CLIENT_ID, redirectUri: REDIRECT_URI, callback: "scheme" };
export const LOCALHOST_CLIENT: ClientConfig = { clientId: localhostClientId(), redirectUri: LOOPBACK_REDIRECT_URI, callback: "paste" };
export const isLoopbackClient = () => clientConfig().callback === "paste";
export const clientConfig = (): ClientConfig => (OAUTH_CLIENT === "localhost" ? LOCALHOST_CLIENT : PRODUCTION_CLIENT);
export const DEFAULT_SERVER = "https://bsky.social";
const PUBLIC_APPVIEW = "https://public.api.bsky.app";
const PLC_DIRECTORY = "https://plc.directory";

export class OAuthError extends Error {
  constructor(public code: string, message?: string) {
    super(message || code);
  }
}

type Jwk = Record<string, unknown>;
export interface DpopKey {
  /** The private key as a JWK, so the session survives restarts. */
  priv: Jwk;
  /** The public key the proofs carry (kty, crv, x, y). */
  pub: Jwk;
}

export interface OAuthSession {
  /** Absent on sessions from before App Password sign-in: OAuth. */
  kind?: "oauth";
  did: string;
  handle: string;
  /** The account's PDS (the resource server). */
  pds: string;
  issuer: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope: string;
  dpop: DpopKey;
  asNonce?: string;
  pdsNonce?: string;
  /** The client the session was issued to; absent for sessions from before (the custom-scheme client). */
  clientId?: string;
}

export interface PendingSignIn {
  state: string;
  verifier: string;
  issuer: string;
  /** The account the user named, which the token's `sub` must match. */
  did?: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
  authorizeUrl: string;
  dpop: DpopKey;
  asNonce?: string;
  createdAt: number;
  /** The client this sign-in used (the exchange must use the same client_id and redirect_uri). */
  clientId?: string;
  redirectUri?: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  scope: string;
  sub: string;
}

// ---- encoding and crypto (WebCrypto, native in NSH) ----

const te = new TextEncoder();

export function b64url(data: Uint8Array | ArrayBuffer): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const b64urlJson = (v: unknown) => b64url(te.encode(JSON.stringify(v)));
const randomString = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256b64url = async (s: string) => b64url(await crypto.subtle.digest("SHA-256", te.encode(s)));

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const signingKeys = new Map<string, unknown>();

export async function newDpopKey(): Promise<DpopKey> {
  const pair = (await crypto.subtle.generateKey(ES256, true, ["sign", "verify"])) as { privateKey: unknown; publicKey: unknown };
  const priv = (await crypto.subtle.exportKey("jwk", pair.privateKey as never)) as Jwk;
  const { kty, crv, x, y } = (await crypto.subtle.exportKey("jwk", pair.publicKey as never)) as Jwk;
  signingKeys.set(String(x), pair.privateKey);
  return { priv, pub: { kty, crv, x, y } };
}

async function signingKey(k: DpopKey) {
  let key = signingKeys.get(String(k.pub.x));
  if (!key) {
    key = await crypto.subtle.importKey("jwk", k.priv as never, ES256, false, ["sign"]);
    signingKeys.set(String(k.pub.x), key);
  }
  return key;
}

/** A DPoP proof (RFC 9449) for one request: unique jti, the method and URL (no query), the server's nonce,
 *  and for resource requests the access token's hash. */
export async function dpopProof(k: DpopKey, method: string, url: string, nonce?: string, accessToken?: string) {
  const u = new URL(url);
  const header = { typ: "dpop+jwt", alg: "ES256", jwk: k.pub };
  const payload: Record<string, unknown> = {
    jti: randomString(16),
    htm: method,
    htu: `${u.origin}${u.pathname}`,
    iat: Math.floor(Date.now() / 1000),
  };
  if (nonce) payload.nonce = nonce;
  if (accessToken) payload.ath = await sha256b64url(accessToken);
  const input = `${b64urlJson(header)}.${b64urlJson(payload)}`;
  // WebCrypto's ECDSA signature is r || s, exactly what JWS wants.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, (await signingKey(k)) as never, te.encode(input));
  return `${input}.${b64url(sig)}`;
}

// ---- HTTP helpers ----

async function getJson<R>(url: string, what: string, timeoutMs = 10_000): Promise<R> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal });
    if (res.status !== 200) throw new OAuthError("http", `Couldn't load ${what} (${res.status})`);
    return (await res.json()) as R;
  } catch (e) {
    if (e instanceof OAuthError) throw e;
    throw new OAuthError("network", `Couldn't reach ${new URL(url).host}`);
  } finally {
    clearTimeout(timer);
  }
}

/** A form POST to the authorization server with a DPoP proof, retried once with the nonce it asks for. */
async function asPost<R>(url: string, params: Record<string, string>, k: DpopKey, nonce: { value?: string }): Promise<R> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        DPoP: await dpopProof(k, "POST", url, nonce.value),
      },
      body: new URLSearchParams(params).toString(),
    });
    const fresh = res.headers.get("DPoP-Nonce");
    if (fresh) nonce.value = fresh;
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(await res.text());
    } catch {
      // not JSON
    }
    if (res.ok) return data as R;
    if (data.error === "use_dpop_nonce" && fresh && attempt === 0) continue;
    throw new OAuthError(String(data.error ?? `http_${res.status}`), String(data.error_description ?? data.error ?? `HTTP ${res.status}`));
  }
}

// ---- identity ----

export interface DidDocument {
  id: string;
  alsoKnownAs?: string[];
  service?: { id: string; type: string; serviceEndpoint: string }[];
}

const HANDLE_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;
const DID_RE = /^did:[a-z]+:[A-Za-z0-9._:%-]+$/;

export async function resolveHandle(handle: string): Promise<string> {
  // The handle's own HTTPS well-known first; then the AppView, which also reads DNS TXT records.
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(`https://${handle}/.well-known/atproto-did`, { signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (res.ok) {
      const did = (await res.text()).trim();
      if (DID_RE.test(did)) return did;
    }
  } catch {
    // no HTTPS resolution for this handle
  }
  try {
    const { did } = await getJson<{ did: string }>(
      `${PUBLIC_APPVIEW}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`,
      "the account",
    );
    if (DID_RE.test(did)) return did;
  } catch {
    // fall through
  }
  throw new OAuthError("handle", `Couldn't find the account @${handle}`);
}

export async function resolveDid(did: string): Promise<DidDocument> {
  let url: string;
  if (did.startsWith("did:plc:")) url = `${PLC_DIRECTORY}/${did}`;
  else if (did.startsWith("did:web:")) {
    const host = decodeURIComponent(did.slice("did:web:".length));
    if (host.includes(":") || host.includes("/")) throw new OAuthError("did", "This kind of account isn't supported");
    url = `https://${host}/.well-known/did.json`;
  } else throw new OAuthError("did", "This kind of account isn't supported");
  const doc = await getJson<DidDocument>(url, "the account's identity");
  if (doc.id !== did) throw new OAuthError("did", "The account's identity document doesn't match");
  return doc;
}

export function pdsOf(doc: DidDocument): string {
  const svc = doc.service?.find(
    (s) => (s.id === "#atproto_pds" || s.id === `${doc.id}#atproto_pds`) && s.type === "AtprotoPersonalDataServer",
  );
  if (!svc) throw new OAuthError("did", "The account has no hosting provider");
  return new URL(svc.serviceEndpoint).origin;
}

export function handleOf(doc: DidDocument): string | undefined {
  return doc.alsoKnownAs?.find((a) => a.startsWith("at://"))?.slice("at://".length).toLowerCase();
}

/** The PDS's authorization server, from its protected-resource metadata. */
async function authServerForPds(pds: string): Promise<string> {
  const meta = await getJson<{ authorization_servers?: string[] }>(`${pds}/.well-known/oauth-protected-resource`, "the hosting provider");
  const as = meta.authorization_servers?.[0];
  if (!as) throw new OAuthError("server", "The hosting provider names no sign-in server");
  return new URL(as).origin;
}

interface AuthServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  pushed_authorization_request_endpoint?: string;
  revocation_endpoint?: string;
  scopes_supported?: string[];
  dpop_signing_alg_values_supported?: string[];
  code_challenge_methods_supported?: string[];
}

async function authServerMetadata(issuer: string): Promise<AuthServerMetadata> {
  const m = await getJson<AuthServerMetadata>(`${issuer}/.well-known/oauth-authorization-server`, "the sign-in server");
  if (m.issuer !== issuer) throw new OAuthError("issuer", "The sign-in server's metadata names another server");
  const supported =
    m.scopes_supported?.includes("atproto") &&
    m.dpop_signing_alg_values_supported?.includes("ES256") &&
    m.code_challenge_methods_supported?.includes("S256") &&
    !!m.pushed_authorization_request_endpoint;
  if (!supported) throw new OAuthError("server", `${new URL(issuer).host} doesn't support Bluesky sign-in`);
  return m;
}

// ---- the flow ----

/** Resolves who signs in and where, pushes the authorization request, and returns what the callback needs.
 *  `input`: a handle or DID; a server URL (`https://…`); or empty for bsky.social. */
export async function beginSignIn(input: string): Promise<PendingSignIn> {
  const raw = input.trim().replace(/^@/, "");
  let issuer: string;
  let did: string | undefined;
  let loginHint: string | undefined;

  if (!raw || /^https?:\/\//i.test(raw)) {
    // A server: a PDS names its authorization server; an entryway (bsky.social) is one.
    let origin: string;
    try {
      origin = new URL(raw || DEFAULT_SERVER).origin;
    } catch {
      throw new OAuthError("server", "Enter a server address like https://bsky.social");
    }
    issuer = await authServerForPds(origin).catch(() => origin);
  } else {
    if (raw.startsWith("did:")) {
      did = raw;
    } else {
      const handle = raw.toLowerCase();
      if (!HANDLE_RE.test(handle)) throw new OAuthError("handle", "Enter a handle like alice.bsky.social");
      did = await resolveHandle(handle);
    }
    const doc = await resolveDid(did);
    // Bidirectional: the handle points at the DID, and the DID document claims the handle.
    if (!raw.startsWith("did:") && handleOf(doc) !== raw.toLowerCase()) {
      throw new OAuthError("handle", `@${raw.toLowerCase()} doesn't point back to its account`);
    }
    issuer = await authServerForPds(pdsOf(doc));
    loginHint = raw.startsWith("did:") ? raw : raw.toLowerCase();
  }

  const meta = await authServerMetadata(issuer);
  const client = clientConfig();
  const dpop = await newDpopKey();
  const verifier = randomString(32);
  const state = randomString(16);
  const nonce: { value?: string } = {};
  const params: Record<string, string> = {
    client_id: client.clientId,
    response_type: "code",
    redirect_uri: client.redirectUri,
    scope: SCOPE,
    state,
    code_challenge: await sha256b64url(verifier),
    code_challenge_method: "S256",
  };
  if (loginHint) params.login_hint = loginHint;
  const par = await asPost<{ request_uri: string }>(meta.pushed_authorization_request_endpoint!, params, dpop, nonce);
  if (!par.request_uri) throw new OAuthError("server", "The sign-in server didn't accept the request");

  return {
    state,
    verifier,
    issuer,
    did,
    tokenEndpoint: meta.token_endpoint,
    revocationEndpoint: meta.revocation_endpoint,
    authorizeUrl: `${meta.authorization_endpoint}?client_id=${encodeURIComponent(client.clientId)}&request_uri=${encodeURIComponent(par.request_uri)}`,
    clientId: client.clientId,
    redirectUri: client.redirectUri,
    dpop,
    asNonce: nonce.value,
    createdAt: Date.now(),
  };
}

/** Whether a link is a sign-in callback: the custom-scheme redirect, or (localhost client) a loopback URL
 *  whose path is the redirect's, whatever its port. */
export function isCallback(url: string) {
  if (url.toLowerCase().startsWith(`${CALLBACK_SCHEME}:`)) return true;
  try {
    const u = new URL(url);
    return u.protocol === "http:" && isLoopback(u.hostname) && u.pathname === new URL(LOOPBACK_REDIRECT_URI).pathname;
  } catch {
    return false;
  }
}

const isLoopback = (host: string) => host === "127.0.0.1" || host === "[::1]";
/** The state a callback link carries, to find its sign-in. */
export function callbackState(url: string): string | null {
  try {
    return new URL(url).searchParams.get("state");
  } catch {
    return null;
  }
}

function checkTokens(t: TokenResponse) {
  if (t.token_type?.toLowerCase() !== "dpop") throw new OAuthError("token", "The server sent the wrong kind of token");
  if (!t.scope?.split(" ").includes("atproto")) throw new OAuthError("token", "The server didn't grant Bluesky access");
  if (!t.sub || !DID_RE.test(t.sub)) throw new OAuthError("token", "The server didn't say which account signed in");
  if (!t.access_token) throw new OAuthError("token", "The server sent no token");
}

/** Takes the callback link, exchanges the code, and verifies the account against its server. */
export async function finishSignIn(pending: PendingSignIn, url: string): Promise<OAuthSession> {
  let q: URLSearchParams;
  try {
    const u = new URL(url);
    const redirect = pending.redirectUri ?? REDIRECT_URI;
    if (redirect === REDIRECT_URI) {
      if (`${u.protocol}${u.pathname}` !== REDIRECT_URI) throw new Error();
    } else {
      // Loopback: scheme, host and path must match the registered redirect; the port may differ.
      const r = new URL(redirect);
      if (u.protocol !== r.protocol || !isLoopback(u.hostname) || u.hostname !== r.hostname || u.pathname !== r.pathname) throw new Error();
    }
    q = u.searchParams;
  } catch {
    throw new OAuthError("callback", "That isn't a sign-in link");
  }
  if (q.get("state") !== pending.state) throw new OAuthError("state", "That sign-in link is from another attempt");
  if (q.get("iss") !== pending.issuer) throw new OAuthError("issuer", "That sign-in link came from the wrong server");
  const error = q.get("error");
  if (error) throw new OAuthError(error, error === "access_denied" ? "Sign-in was cancelled" : q.get("error_description") || error);
  const code = q.get("code");
  if (!code) throw new OAuthError("callback", "The sign-in link has no code");

  const nonce = { value: pending.asNonce };
  const t = await asPost<TokenResponse>(
    pending.tokenEndpoint,
    { grant_type: "authorization_code", code, redirect_uri: pending.redirectUri ?? REDIRECT_URI, code_verifier: pending.verifier, client_id: pending.clientId ?? LEGACY_CLIENT_ID },
    pending.dpop,
    nonce,
  );
  checkTokens(t);
  if (pending.did && t.sub !== pending.did) {
    throw new OAuthError("sub", "You signed in with a different account than the one you entered");
  }
  // The server is only trusted for accounts it hosts: the account's PDS must name this issuer.
  const doc = await resolveDid(t.sub);
  const pds = pdsOf(doc);
  if ((await authServerForPds(pds)) !== pending.issuer) {
    throw new OAuthError("issuer", "That account isn't hosted by the server you signed in with");
  }
  return {
    did: t.sub,
    handle: handleOf(doc) ?? t.sub,
    pds,
    issuer: pending.issuer,
    tokenEndpoint: pending.tokenEndpoint,
    revocationEndpoint: pending.revocationEndpoint,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + (t.expires_in ?? 300) * 1000,
    scope: t.scope,
    dpop: pending.dpop,
    asNonce: nonce.value,
    clientId: pending.clientId,
  };
}

/** New tokens for the session. Refresh tokens are single use: the caller serializes refreshes. */
export async function refreshSession(s: OAuthSession): Promise<OAuthSession> {
  if (!s.refreshToken) throw new OAuthError("invalid_grant", "Your session ended. Sign in again.");
  const nonce = { value: s.asNonce };
  const t = await asPost<TokenResponse>(
    s.tokenEndpoint,
    { grant_type: "refresh_token", refresh_token: s.refreshToken, client_id: s.clientId ?? LEGACY_CLIENT_ID },
    s.dpop,
    nonce,
  );
  checkTokens(t);
  if (t.sub !== s.did) throw new OAuthError("sub", "The server refreshed another account");
  return {
    ...s,
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? s.refreshToken,
    expiresAt: Date.now() + (t.expires_in ?? 300) * 1000,
    scope: t.scope,
    asNonce: nonce.value,
  };
}

export async function revoke(s: OAuthSession) {
  if (!s.revocationEndpoint || !s.refreshToken) return;
  await asPost(s.revocationEndpoint, { token: s.refreshToken, client_id: s.clientId ?? LEGACY_CLIENT_ID }, s.dpop, { value: s.asNonce }).catch(() => {});
}

/** An errors that ends the session: the server no longer honors its tokens. */
export function endsSession(e: unknown) {
  return e instanceof OAuthError && ["invalid_grant", "invalid_token", "unauthorized_client", "sub", "invalid_dpop_proof"].includes(e.code);
}

// ---- resource requests ----

export interface PdsResponse {
  status: number;
  ok: boolean;
  text: string;
  /** The access token expired or was revoked: refresh, then try again. */
  needsRefresh?: boolean;
}

/** A request to the PDS with the DPoP-bound access token, retried once with the nonce the PDS asks for. */
export async function pdsRequest(
  s: OAuthSession,
  method: "GET" | "POST",
  url: string,
  init: { headers?: Record<string, string>; body?: string | Uint8Array } = {},
): Promise<PdsResponse> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        ...init.headers,
        Authorization: `DPoP ${s.accessToken}`,
        DPoP: await dpopProof(s.dpop, method, url, s.pdsNonce, s.accessToken),
      },
      body: init.body,
    });
    const fresh = res.headers.get("DPoP-Nonce");
    if (fresh) s.pdsNonce = fresh;
    const text = await res.text();
    if (res.status === 401) {
      const www = res.headers.get("WWW-Authenticate") ?? "";
      if ((/use_dpop_nonce/.test(www) || /use_dpop_nonce/.test(text)) && fresh && attempt === 0) continue;
      if (/invalid_token/.test(www) || /"(ExpiredToken|InvalidToken)"/.test(text)) return { status: 401, ok: false, text, needsRefresh: true };
    }
    return { status: res.status, ok: res.ok, text };
  }
}
