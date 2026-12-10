// App-password sign-in (com.atproto.server.createSession): the alternative to OAuth. The user gives their handle
// (or email) and an App Password, never the main password; the session is a pair of bearer JWTs.
import { DEFAULT_SERVER, OAuthError, pdsOf, resolveDid, resolveHandle, type PdsResponse } from "./oauth";

export interface PasswordSession {
  kind: "password";
  did: string;
  handle: string;
  /** The account's PDS, where every signed-in call goes. */
  pds: string;
  accessToken: string;
  refreshToken: string;
  /** Who the tokens were created at (the PDS or the bsky.social entryway). */
  service: string;
}

interface SessionResponse {
  accessJwt: string;
  refreshJwt: string;
  did: string;
  handle: string;
  didDoc?: { service?: { id: string; type: string; serviceEndpoint: string }[] };
}

const HANDLE_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** What the user typed: a handle (`@` optional), a DID or an email. */
export const normalizeIdentifier = (input: string) => input.trim().replace(/^@/, "");

/** The server that makes the session: the account's own PDS for a handle or DID that resolves; otherwise (an email,
 *  or no resolution) the bsky.social entryway, which knows the account. */
export async function serviceFor(identifier: string): Promise<string> {
  const id = identifier.toLowerCase();
  try {
    let did: string | undefined;
    if (id.startsWith("did:")) did = identifier;
    else if (HANDLE_RE.test(id)) did = await resolveHandle(id);
    if (did) return pdsOf(await resolveDid(did));
  } catch {
    // fall back to the entryway
  }
  return DEFAULT_SERVER;
}

async function call(url: string, init: RequestInit): Promise<{ status: number; ok: boolean; data: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new OAuthError("network", `Couldn't reach ${new URL(url).host}`);
  }
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(await res.text());
  } catch {
    // not JSON
  }
  return { status: res.status, ok: res.ok, data };
}

/** Signs in. Throws `OAuthError("AuthFactorTokenRequired")` when the account wants the code it emailed: call again with it. */
export async function createSession(identifierInput: string, password: string, authFactorToken?: string): Promise<PasswordSession> {
  const identifier = normalizeIdentifier(identifierInput);
  if (!identifier) throw new OAuthError("identifier", "Enter your handle or email");
  if (!password) throw new OAuthError("password", "Enter your App Password");
  const service = await serviceFor(identifier);
  const body: Record<string, string> = { identifier, password };
  if (authFactorToken?.trim()) body.authFactorToken = authFactorToken.trim();
  const r = await call(`${service}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const code = String(r.data.error ?? `http_${r.status}`);
    if (code === "AuthFactorTokenRequired") throw new OAuthError(code, "Enter the code we emailed you");
    if (code === "AuthenticationRequired" || r.status === 401) {
      throw new OAuthError(code, authFactorToken ? "That code or password wasn't accepted" : "Wrong handle or App Password");
    }
    throw new OAuthError(code, String(r.data.message ?? code));
  }
  const s = r.data as unknown as SessionResponse;
  if (!s.accessJwt || !s.refreshJwt || !s.did) throw new OAuthError("session", "The server sent no session");
  let pds = service;
  try {
    const svc = s.didDoc?.service?.find((x) => x.id === "#atproto_pds" || x.id.endsWith("#atproto_pds"));
    pds = svc ? new URL(svc.serviceEndpoint).origin : pdsOf(await resolveDid(s.did));
  } catch {
    // keep the service that made the session
  }
  return { kind: "password", did: s.did, handle: s.handle ?? s.did, pds, accessToken: s.accessJwt, refreshToken: s.refreshJwt, service };
}

/** New tokens. Refresh tokens are single use: the caller serializes refreshes. A refused refresh ends the session. */
export async function refreshSession(s: PasswordSession): Promise<PasswordSession> {
  const r = await call(`${s.pds}/xrpc/com.atproto.server.refreshSession`, {
    method: "POST",
    headers: { Authorization: `Bearer ${s.refreshToken}`, Accept: "application/json" },
  });
  if (!r.ok) {
    const code = String(r.data.error ?? "");
    if (r.status === 400 || r.status === 401) throw new OAuthError("invalid_grant", "Your session ended. Sign in again.");
    throw new OAuthError(code || `http_${r.status}`, String(r.data.message ?? `HTTP ${r.status}`));
  }
  const n = r.data as unknown as SessionResponse;
  if (n.did !== s.did) throw new OAuthError("sub", "The server refreshed another account");
  return { ...s, accessToken: n.accessJwt, refreshToken: n.refreshJwt, handle: n.handle ?? s.handle };
}

/** Ends the session on the server (fire and forget). */
export async function deleteSession(s: PasswordSession) {
  await call(`${s.pds}/xrpc/com.atproto.server.deleteSession`, { method: "POST", headers: { Authorization: `Bearer ${s.refreshToken}` } }).catch(() => {});
}

/** A request to the PDS with the bearer token; an expired or invalid token asks for a refresh. */
export async function pdsRequest(
  s: PasswordSession,
  method: "GET" | "POST",
  url: string,
  init: { headers?: Record<string, string>; body?: string | Uint8Array } = {},
): Promise<PdsResponse> {
  const res = await fetch(url, { method, headers: { ...init.headers, Authorization: `Bearer ${s.accessToken}` }, body: init.body });
  const text = await res.text();
  if ((res.status === 400 || res.status === 401) && /"(ExpiredToken|InvalidToken)"/.test(text)) {
    return { status: res.status, ok: false, text, needsRefresh: true };
  }
  return { status: res.status, ok: res.ok, text };
}
