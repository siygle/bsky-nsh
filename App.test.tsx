import { expect, open, test } from "nsh/test";

const post = (i: number) => ({
  post: {
    uri: `at://did:plc:alice/app.bsky.feed.post/${i}`,
    cid: `cid${i}`,
    author: { did: "did:plc:alice", handle: "alice.test", displayName: "Alice" },
    record: { text: `Hello from post ${i} #nsh`, createdAt: new Date().toISOString(), facets: [] },
    indexedAt: new Date().toISOString(),
    likeCount: 3,
    repostCount: 1,
    replyCount: 0,
  },
});

const network = {
  "GET https://public.api.bsky.app/xrpc/app.bsky.feed.getFeed*": {
    status: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ feed: [post(1), post(2)], cursor: undefined }),
  },
};

test("shows the Discover feed signed out", async () => {
  const app = await open("./App.tsx", { network });
  await app.waitFor("text:Hello from post 1 #nsh");
  expect(app.texts()).toContain("Discover");
  expect(app.texts()).toContain("Alice");
});

test("liking while signed out asks to sign in", async () => {
  const app = await open("./App.tsx", { network });
  await app.waitFor("text:Hello from post 1 #nsh");
  await app.press("label:Like >> nth=0");
  expect(app.texts()).toContain("Sign in to interact with posts");
});

test("the profile tab shows sign in", async () => {
  const app = await open("./App.tsx", { network, platform: "linux" });
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
});

// ---- platform looks ----

const OMARCHY_COLORS = `mode = "dark"
accent = "#7aa2f7"
background = "#1a1b26"
foreground = "#a9b1d6"
red = "#f7768e"
green = "#9ece6a"
magenta = "#ad8ee6"
`;

test("colors.toml parsing takes quoted, bare and commented values", async () => {
  const { parseColorsToml } = await import("./src/omarchy");
  const c = parseColorsToml(`# comment\naccent = "#7aa2f7"\nbackground = #1a1b26 # trailing\nforeground='#a9b1d6'\n[section]\n`);
  expect(c).toEqual({ accent: "#7aa2f7", background: "#1a1b26", foreground: "#a9b1d6" });
});

test("the Omarchy theme maps the palette and the rounding", async () => {
  const { omarchyTheme, parseColorsToml } = await import("./src/omarchy");
  const t = omarchyTheme(parseColorsToml(OMARCHY_COLORS), 0, "JetBrainsMono Nerd Font");
  expect(t.cssVars.dark!.primary).toBe("#7aa2f7");
  expect(t.cssVars.dark!.background).toBe("#1a1b26");
  expect(t.cssVars.dark!["primary-foreground"]).toBe("#000000");
  expect(t.cssVars.theme!.radius).toBe("0px");
  expect(t.cssVars.theme!["font-sans"]).toBe("JetBrainsMono Nerd Font");
});

test("Android uses the Material look", async () => {
  const app = await open("./App.tsx", { network, platform: "android" });
  await app.waitFor("text:Hello from post 1 #nsh");
  await app.waitFor("id:look-material");
});

test("desktop keys: j moves, l likes the post under the cursor (asks to sign in)", async () => {
  const app = await open("./App.tsx", { network, platform: "linux", width: 1100, height: 800 });
  await app.waitFor("text:Hello from post 1 #nsh");
  await app.keyboard.press("j");
  await app.keyboard.press("l");
  expect(app.texts()).toContain("Sign in to interact with posts");
  await app.keyboard.press("shift+/");
  await app.waitFor("text:Keyboard shortcuts");
});

// ---- OAuth sign-in (AT Protocol: PAR + PKCE + DPoP), against a stubbed account, PDS and auth server ----

type Req = { method: string; url: string; headers: Record<string, string>; body?: string | null };

const PDS = "https://pds.test";
const AUTH = "https://auth.test";
const ALICE = "did:plc:alice";
const CALLBACK = "io.github.siygle:/callback";

const hdr = (r: Req, name: string) => Object.entries(r.headers).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
const unb64url = (s: string) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return atob(s);
};
/** A DPoP proof's header and payload. */
const jwt = (token: string) => {
  const [h, p] = token.split(".");
  return { header: JSON.parse(unb64url(h)), payload: JSON.parse(unb64url(p)) };
};
const form = (body?: string | null) => Object.fromEntries(new URLSearchParams(body ?? ""));
const callback = (q: Record<string, string>) => `${CALLBACK}?${new URLSearchParams(q).toString()}`;

/** The network of an account alice.test on pds.test, signing in at auth.test. Both servers ask for a DPoP nonce first. */
function oauthNetwork(opts: { sub?: string } = {}) {
  const log = { par: [] as Record<string, string>[], parProofs: [] as any[], token: [] as Record<string, string>[], pds: [] as Req[] };
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({
    status,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const routes = {
    ...network,
    "GET https://alice.test/.well-known/atproto-did": { status: 200, headers: { "content-type": "text/plain" }, body: ALICE },
    [`GET https://plc.directory/${ALICE}`]: json({
      id: ALICE,
      alsoKnownAs: ["at://alice.test"],
      service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: PDS }],
    }),
    "GET https://plc.directory/did:plc:mallory": json({
      id: "did:plc:mallory",
      alsoKnownAs: ["at://mallory.test"],
      service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: PDS }],
    }),
    [`GET ${PDS}/.well-known/oauth-protected-resource`]: json({ resource: PDS, authorization_servers: [AUTH] }),
    [`GET ${AUTH}/.well-known/oauth-authorization-server`]: json({
      issuer: AUTH,
      authorization_endpoint: `${AUTH}/oauth/authorize`,
      token_endpoint: `${AUTH}/oauth/token`,
      pushed_authorization_request_endpoint: `${AUTH}/oauth/par`,
      revocation_endpoint: `${AUTH}/oauth/revoke`,
      scopes_supported: ["atproto", "transition:generic"],
      dpop_signing_alg_values_supported: ["ES256"],
      code_challenge_methods_supported: ["S256"],
    }),
    [`POST ${AUTH}/oauth/par`]: (r: Req) => {
      const proof = jwt(hdr(r, "DPoP")!);
      log.parProofs.push(proof);
      if (proof.payload.nonce !== "as-1") return json({ error: "use_dpop_nonce" }, 400, { "DPoP-Nonce": "as-1" });
      log.par.push(form(r.body));
      return json({ request_uri: "urn:ietf:params:oauth:request_uri:req-1", expires_in: 60 }, 201);
    },
    [`POST ${AUTH}/oauth/token`]: (r: Req) => {
      const f = form(r.body);
      log.token.push(f);
      if (jwt(hdr(r, "DPoP")!).payload.nonce !== "as-1") return json({ error: "use_dpop_nonce" }, 400, { "DPoP-Nonce": "as-1" });
      return json({
        access_token: "at-1",
        refresh_token: "rt-1",
        token_type: "DPoP",
        expires_in: 300,
        scope: "atproto transition:generic",
        sub: opts.sub ?? ALICE,
      });
    },
    [`GET ${PDS}/xrpc/*`]: (r: Req) => {
      log.pds.push(r);
      if (jwt(hdr(r, "DPoP")!).payload.nonce !== "pds-1") {
        return json({ error: "use_dpop_nonce" }, 401, { "DPoP-Nonce": "pds-1", "WWW-Authenticate": 'DPoP error="use_dpop_nonce"' });
      }
      const nsid = new URL(r.url).pathname.slice("/xrpc/".length);
      if (nsid === "app.bsky.notification.getUnreadCount") return json({ count: 3 });
      if (nsid === "app.bsky.actor.getProfile") return json({ did: ALICE, handle: "alice.test", displayName: "Alice" });
      return json({ feed: [], notifications: [] });
    },
  };
  return { routes, log };
}

async function startSignIn(routes: Record<string, unknown>) {
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
  await app.type("id:handle", "alice.test");
  await app.press("label:Sign in with Bluesky");
  await app.waitFor("text:Waiting for your browser…");
  return app;
}

test("sign in: PAR with PKCE and DPoP (nonce retry), the browser, the callback, then DPoP-bound PDS calls", async () => {
  const { routes, log } = oauthNetwork();
  const app = await startSignIn(routes);

  // PAR: first proof had no nonce and was refused, the retry carried the server's.
  expect(log.parProofs).toHaveLength(2);
  expect(log.parProofs[0].payload.nonce).toBeUndefined();
  expect(log.parProofs[1].header).toMatchObject({ typ: "dpop+jwt", alg: "ES256", jwk: { kty: "EC", crv: "P-256" } });
  expect(log.parProofs[1].header.jwk.d).toBeUndefined();
  expect(log.parProofs[1].payload).toMatchObject({ htm: "POST", htu: `${AUTH}/oauth/par`, nonce: "as-1" });
  const par = log.par[0];
  expect(par).toMatchObject({
    client_id: "https://siygle.github.io/bsky-nsh/oauth-client-metadata.json",
    response_type: "code",
    redirect_uri: CALLBACK,
    scope: "atproto transition:generic",
    code_challenge_method: "S256",
    login_hint: "alice.test",
  });
  expect(par.state.length).toBeGreaterThan(10);
  expect(Object.keys(app.storage())).toContain(`bsky.oauth.pending.${par.state}`);

  // The browser gets the server's page for the pushed request; nothing else.
  expect(app.openedUrls()).toEqual([
    `${AUTH}/oauth/authorize?client_id=${encodeURIComponent(par.client_id)}&request_uri=${encodeURIComponent("urn:ietf:params:oauth:request_uri:req-1")}`,
  ]);

  await app.openWithUrl(callback({ state: par.state, iss: AUTH, code: "code-1" }));
  await app.waitUntil(() => !!app.storage()["bsky.session"]);

  // The code exchange proves the PKCE verifier and keeps the nonce.
  const tokenReq = log.token.at(-1)!;
  expect(tokenReq).toMatchObject({ grant_type: "authorization_code", code: "code-1", redirect_uri: CALLBACK });
  const { sha256b64url } = await import("./src/oauth");
  expect(await sha256b64url(tokenReq.code_verifier)).toBe(par.code_challenge);

  const s = JSON.parse(app.storage()["bsky.session"]);
  expect(s).toMatchObject({ did: ALICE, handle: "alice.test", pds: PDS, issuer: AUTH, accessToken: "at-1", refreshToken: "rt-1" });
  expect(Object.keys(app.storage()).filter((k) => k.startsWith("bsky.oauth.pending."))).toEqual([]);

  // PDS calls carry the token as DPoP, a proof bound to it (ath), and the PDS's nonce, which is kept.
  await app.waitUntil(() => JSON.parse(app.storage()["bsky.session"]).pdsNonce === "pds-1");
  const req = log.pds.find((r) => r.url.includes("getUnreadCount") && jwt(hdr(r, "DPoP")!).payload.nonce === "pds-1")!;
  expect(hdr(req, "Authorization")).toBe("DPoP at-1");
  const proof = jwt(hdr(req, "DPoP")!).payload;
  expect(proof).toMatchObject({ htm: "GET", htu: `${PDS}/xrpc/app.bsky.notification.getUnreadCount`, ath: await sha256b64url("at-1") });
  await app.waitFor("text:Signed in as @alice.test");
});

test("a link with an unknown state is ignored", async () => {
  const { routes, log } = oauthNetwork();
  const app = await startSignIn(routes);
  await app.openWithUrl(callback({ state: "someone-elses", iss: AUTH, code: "code-1" }));
  expect(log.token).toHaveLength(0);
  expect(app.storage()["bsky.session"]).toBeUndefined();
  expect(app.texts()).toContain("Waiting for your browser…");
});

test("a callback from another server (iss) is refused before any token request", async () => {
  const { routes, log } = oauthNetwork();
  const app = await startSignIn(routes);
  const state = log.par[0].state;
  await app.openWithUrl(callback({ state, iss: "https://evil.test", code: "code-1" }));
  await app.waitFor("text:That sign-in link came from the wrong server");
  expect(log.token).toHaveLength(0);
  expect(app.storage()["bsky.session"]).toBeUndefined();
  // One use: the same link again does nothing.
  await app.openWithUrl(callback({ state, iss: AUTH, code: "code-1" }));
  expect(log.token).toHaveLength(0);
});

test("signing in as another account than the one entered (sub) is refused", async () => {
  const { routes, log } = oauthNetwork({ sub: "did:plc:mallory" });
  const app = await startSignIn(routes);
  await app.openWithUrl(callback({ state: log.par[0].state, iss: AUTH, code: "code-1" }));
  await app.waitFor("text:You signed in with a different account than the one you entered");
  expect(app.storage()["bsky.session"]).toBeUndefined();
});

test("cancel stops waiting and forgets the sign-in", async () => {
  const { routes, log } = oauthNetwork();
  const app = await startSignIn(routes);
  await app.press("label:Cancel");
  await app.waitFor("label:Sign in with Bluesky");
  await app.openWithUrl(callback({ state: log.par[0].state, iss: AUTH, code: "code-1" }));
  expect(log.token).toHaveLength(0);
});

async function storedSession(over: Record<string, unknown> = {}) {
  const { newDpopKey } = await import("./src/oauth");
  return JSON.stringify({
    did: ALICE,
    handle: "alice.test",
    pds: PDS,
    issuer: AUTH,
    tokenEndpoint: `${AUTH}/oauth/token`,
    accessToken: "old",
    refreshToken: "rt-1",
    expiresAt: Date.now() - 1000,
    scope: "atproto transition:generic",
    dpop: await newDpopKey(),
    asNonce: "as-1",
    pdsNonce: "pds-1",
    ...over,
  });
}

/** A PDS that rejects the expired token `old`, and an auth server that refreshes `rt-1` once. */
function refreshNetwork(refused = false) {
  const log = { refreshes: [] as Record<string, string>[], pds: [] as Req[] };
  const routes = {
    ...network,
    [`POST ${AUTH}/oauth/token`]: (r: Req) => {
      log.refreshes.push(form(r.body));
      if (refused) return { status: 400, body: { error: "invalid_grant", error_description: "refresh token revoked" } };
      return {
        status: 200,
        body: { access_token: "new", refresh_token: "rt-2", token_type: "DPoP", expires_in: 300, scope: "atproto transition:generic", sub: ALICE },
      };
    },
    [`GET ${PDS}/xrpc/*`]: (r: Req) => {
      log.pds.push(r);
      if (hdr(r, "Authorization") !== "DPoP new") {
        return { status: 401, headers: { "WWW-Authenticate": 'DPoP error="invalid_token"' }, body: { error: "InvalidToken" } };
      }
      return { status: 200, body: r.url.includes("getUnreadCount") ? { count: 2 } : { feed: [] } };
    },
  };
  return { routes, log };
}

test("an expired token is refreshed once (refresh tokens are single use), saved, and the calls retried", async () => {
  const { routes, log } = refreshNetwork();
  const app = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.session": await storedSession() } });
  await app.waitUntil(() => JSON.parse(app.storage()["bsky.session"] ?? "{}").accessToken === "new");
  await app.waitUntil(() => log.pds.some((r) => r.url.includes("getUnreadCount") && hdr(r, "Authorization") === "DPoP new"));
  // The timeline and the unread count both hit 401 at start: one refresh served them.
  expect(log.refreshes).toHaveLength(1);
  expect(log.refreshes[0]).toMatchObject({ grant_type: "refresh_token", refresh_token: "rt-1" });
  expect(JSON.parse(app.storage()["bsky.session"]).refreshToken).toBe("rt-2");
});

test("a refused refresh signs out", async () => {
  const { routes } = refreshNetwork(true);
  const app = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.session": await storedSession() } });
  await app.waitUntil(() => app.storage()["bsky.session"] === undefined);
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
});

test("an app-password session from before OAuth is discarded", async () => {
  const old = JSON.stringify({ did: ALICE, handle: "alice.test", accessJwt: "a", refreshJwt: "r", service: "https://bsky.social" });
  const app = await open("./App.tsx", { network, platform: "linux", storage: { "bsky.session": old } });
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
  expect(app.storage()["bsky.session"]).toBeUndefined();
});

// ---- OAuth pure parts ----

test("b64url is base64url without padding", async () => {
  const { b64url } = await import("./src/oauth");
  expect(b64url(new Uint8Array([]))).toBe("");
  expect(b64url(new TextEncoder().encode("hello"))).toBe("aGVsbG8");
  expect(b64url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  expect(b64url(new Uint8Array([0xfb, 0xff, 0xbf]).buffer)).toBe("-_-_");
});

test("dpopProof is an ES256 JWT that verifies with the public JWK", async () => {
  const { dpopProof, newDpopKey, sha256b64url } = await import("./src/oauth");
  const key = await newDpopKey();
  const proof = await dpopProof(key, "GET", `${PDS}/xrpc/app.bsky.feed.getTimeline?limit=30`, "n-1", "tok");
  const [h, p, sig] = proof.split(".");
  const { header, payload } = jwt(proof);
  expect(header).toEqual({ typ: "dpop+jwt", alg: "ES256", jwk: key.pub });
  expect(payload).toMatchObject({ htm: "GET", htu: `${PDS}/xrpc/app.bsky.feed.getTimeline`, nonce: "n-1", ath: await sha256b64url("tok") });
  expect(typeof payload.jti).toBe("string");
  expect(Math.abs(payload.iat - Date.now() / 1000)).toBeLessThan(60);

  const pub = await crypto.subtle.importKey("jwk", key.pub as never, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const sigBytes = Uint8Array.from(unb64url(sig), (c) => c.charCodeAt(0));
  expect(sigBytes.length).toBe(64);
  const input = new TextEncoder().encode(`${h}.${p}`);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, sigBytes, input)).toBe(true);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, sigBytes, new TextEncoder().encode(`${h}.x`))).toBe(false);
});

test("finishSignIn refuses a link of another attempt (state) or server (iss)", async () => {
  const { finishSignIn, newDpopKey } = await import("./src/oauth");
  const pending = {
    state: "s-1",
    verifier: "v",
    issuer: AUTH,
    did: ALICE,
    tokenEndpoint: `${AUTH}/oauth/token`,
    authorizeUrl: `${AUTH}/oauth/authorize`,
    dpop: await newDpopKey(),
    createdAt: Date.now(),
  };
  await expect(finishSignIn(pending, callback({ state: "s-2", iss: AUTH, code: "c" }))).rejects.toMatchObject({ code: "state" });
  await expect(finishSignIn(pending, callback({ state: "s-1", iss: "https://evil.test", code: "c" }))).rejects.toMatchObject({ code: "issuer" });
  await expect(finishSignIn(pending, `bluesky-nsh:/callback?state=s-1&iss=${AUTH}&code=c`)).rejects.toMatchObject({ code: "callback" });
});

// ---- signed in: features on top of the PDS ----

type Handler = (q: URLSearchParams, body: any, r: Req) => unknown;

/** A signed-in app against a PDS answering `handlers` by NSID (anything else: an empty page). */
async function signedIn(handlers: Record<string, Handler>, opts: { platform?: "linux" | "android" | "ios"; storage?: Record<string, string> } = {}) {
  const calls: { nsid: string; q: URLSearchParams; body: any; headers: Record<string, string> }[] = [];
  const answer = (r: Req) => {
    const u = new URL(r.url);
    const nsid = u.pathname.slice("/xrpc/".length);
    let body: any;
    try {
      body = r.body ? JSON.parse(r.body) : undefined;
    } catch {
      body = r.body; // not JSON: an upload's bytes
    }
    calls.push({ nsid, q: u.searchParams, body, headers: r.headers } as never);
    const h = handlers[nsid];
    const out = h ? h(u.searchParams, body, r) : { feed: [], notifications: [], count: 0 };
    // A handler fails a call with `{ status, error }`.
    const failed = out && typeof out === "object" && "status" in out ? (out as { status: number }) : null;
    return { status: failed?.status ?? 200, body: out };
  };
  const routes = { ...network, [`GET ${PDS}/xrpc/*`]: answer, [`POST ${PDS}/xrpc/*`]: answer };
  const app = await open("./App.tsx", {
    network: routes as never,
    platform: opts.platform ?? "linux",
    width: 1100,
    height: 800,
    storage: { "bsky.session": await storedSession({ accessToken: "tok", expiresAt: Date.now() + 3600_000 }), ...opts.storage },
  });
  const called = (nsid: string) => calls.filter((c) => c.nsid === nsid);
  return { app, calls, called };
}

const me = { did: ALICE, handle: "alice.test", displayName: "Alice" };
const bob = { did: "did:plc:bob", handle: "bob.test", displayName: "Bob" };
const postBy = (author: typeof me, i: number, text = `Post ${i} by ${author.displayName}`) => ({
  post: {
    uri: `at://${author.did}/app.bsky.feed.post/p${i}`,
    cid: `c${i}`,
    author,
    record: { text, createdAt: new Date().toISOString() },
    indexedAt: new Date().toISOString(),
    likeCount: 2,
    repostCount: 1,
    replyCount: 0,
    quoteCount: 1,
  },
});

test("post menu: copy link and text, translate, open in browser", async () => {
  const { app } = await signedIn({ "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 1, "Hallo Welt")] }) });
  await app.waitFor("text:Hallo Welt");
  const pick = (label: string) => app.onDialog((d) => (d.title === "Post" ? label : null));

  pick("Copy link to post");
  await app.press("id:following-feed >> label:More options >> nth=0");
  expect(app.clipboard()).toBe("https://bsky.app/profile/bob.test/post/p1");
  expect(app.dialogs()[0].buttons).not.toContain("Delete post");

  pick("Copy post text");
  await app.press("id:following-feed >> label:More options >> nth=0");
  expect(app.clipboard()).toBe("Hallo Welt");

  pick("Translate");
  await app.press("id:following-feed >> label:More options >> nth=0");
  expect(app.openedUrls().at(-1)).toBe("https://translate.google.com/?sl=auto&tl=en&text=Hallo%20Welt");

  pick("Open in browser");
  await app.press("id:following-feed >> label:More options >> nth=0");
  expect(app.openedUrls().at(-1)).toBe("https://bsky.app/profile/bob.test/post/p1");
});

test("post menu: the author deletes their post after confirming", async () => {
  const { app, called } = await signedIn({ "app.bsky.feed.getTimeline": () => ({ feed: [postBy(me, 7)] }), "com.atproto.repo.deleteRecord": () => ({}) });
  await app.waitFor("text:Post 7 by Alice");
  app.onDialog((d) => (d.title === "Post" ? "Delete post" : "Cancel"));
  await app.press("id:following-feed >> label:More options >> nth=0");
  expect(called("com.atproto.repo.deleteRecord")).toHaveLength(0);

  app.onDialog((d) => (d.title === "Post" ? "Delete post" : "Delete"));
  await app.press("id:following-feed >> label:More options >> nth=0");
  await app.waitUntil(() => called("com.atproto.repo.deleteRecord").length === 1);
  expect(called("com.atproto.repo.deleteRecord")[0].body).toEqual({ repo: ALICE, collection: "app.bsky.feed.post", rkey: "p7" });
  await app.waitFor("text:Post deleted");
});

test("a profile shows its pinned post first, and the post again in its place", async () => {
  const pinned = { ...postBy(bob, 1, "My pinned post"), reason: { $type: "app.bsky.feed.defs#reasonPin" } };
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...bob, followersCount: 1, followsCount: 2, postsCount: 2 }),
    "app.bsky.feed.getAuthorFeed": () => ({ feed: [pinned, postBy(bob, 2), postBy(bob, 1, "My pinned post")] }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 3)] }),
  });
  await app.waitFor("text:Post 3 by Bob");
  await app.press("id:following-feed >> text:Bob >> nth=0");
  await app.waitFor("text:📌 Pinned");
  expect(called("app.bsky.feed.getAuthorFeed")[0].q.get("includePins")).toBe("true");
  expect(app.count("id:profile-feed >> text:My pinned post")).toBe(2);
  // Other tabs don't ask for it.
  await app.press("label:Replies");
  await app.waitUntil(() => called("app.bsky.feed.getAuthorFeed").some((c) => c.q.get("filter") === "posts_with_replies"));
  expect(called("app.bsky.feed.getAuthorFeed").at(-1)!.q.get("includePins")).toBeNull();
});

test("a profile's follower and following counts open the lists", async () => {
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...bob, followersCount: 1, followsCount: 1, postsCount: 0 }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 3)] }),
    "app.bsky.graph.getFollowers": () => ({ followers: [{ did: "did:plc:carol", handle: "carol.test", displayName: "Carol" }] }),
    "app.bsky.graph.getFollows": () => ({ follows: [{ did: "did:plc:dave", handle: "dave.test", displayName: "Dave" }] }),
  });
  await app.waitFor("text:Post 3 by Bob");
  await app.press("id:following-feed >> text:Bob >> nth=0");
  await app.press("text:1 followers");
  await app.waitFor("id:people-followers >> text:Carol");
  expect(called("app.bsky.graph.getFollowers")[0].q.get("actor")).toBe(bob.did);
  await app.back();
  await app.press("text:1 following");
  await app.waitFor("id:people-follows >> text:Dave");
  // An account in the list opens its profile.
  await app.press("id:people-follows >> text:Dave");
  await app.waitUntil(() => called("app.bsky.actor.getProfile").some((c) => c.q.get("actor") === "did:plc:dave"));
});

test("a post's counts open who liked it, who reposted it, and its quotes", async () => {
  const p = postBy(bob, 4, "Counted post");
  const carol = { did: "did:plc:carol", handle: "carol.test", displayName: "Carol" };
  const { app, called } = await signedIn({
    "app.bsky.feed.getTimeline": () => ({ feed: [p] }),
    "app.bsky.feed.getPostThread": () => ({ thread: { $type: "app.bsky.feed.defs#threadViewPost", post: p.post, replies: [] } }),
    "app.bsky.feed.getLikes": () => ({ likes: [{ actor: carol, createdAt: "", indexedAt: "" }] }),
    "app.bsky.feed.getRepostedBy": () => ({ repostedBy: [{ did: "did:plc:dave", handle: "dave.test", displayName: "Dave" }] }),
    "app.bsky.feed.getQuotes": () => ({ posts: [postBy(carol as typeof me, 9, "Quoting Bob").post] }),
  });
  await app.press("id:following-feed >> text:Counted post");
  await app.waitFor("id:thread >> text:2 likes");
  await app.press("text:2 likes");
  await app.waitFor("id:people-likes >> text:Carol");
  expect(called("app.bsky.feed.getLikes")[0].q.get("uri")).toBe(p.post.uri);
  await app.back();
  await app.press("text:1 reposts");
  await app.waitFor("id:people-reposts >> text:Dave");
  await app.back();
  await app.press("text:1 quotes");
  await app.waitFor("id:quotes >> text:Quoting Bob");
  expect(called("app.bsky.feed.getQuotes")[0].q.get("uri")).toBe(p.post.uri);
});

test("mute, block and unblock an account from its profile", async () => {
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...bob, followersCount: 0, followsCount: 0, postsCount: 0, viewer: {} }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 3)] }),
    "app.bsky.graph.muteActor": () => ({}),
    "com.atproto.repo.createRecord": (_, b) => ({ uri: `at://${ALICE}/${b.collection}/blk1`, cid: "x" }),
    "com.atproto.repo.deleteRecord": () => ({}),
  });
  await app.press("id:following-feed >> text:Bob >> nth=0");
  await app.waitFor("text:@bob.test");
  const choose = (first: string, then = "Cancel") => app.onDialog((d) => (d.title === "@bob.test" ? first : then));

  choose("Mute account");
  await app.press("label:More options");
  await app.waitUntil(() => called("app.bsky.graph.muteActor").length === 1);
  expect(called("app.bsky.graph.muteActor")[0].body).toEqual({ actor: bob.did });
  await app.waitFor("text:Muted");

  choose("Block account", "Block");
  await app.press("label:More options");
  await app.waitUntil(() => called("com.atproto.repo.createRecord").length === 1);
  expect(called("com.atproto.repo.createRecord")[0].body).toMatchObject({ repo: ALICE, collection: "app.bsky.graph.block", record: { subject: bob.did } });
  await app.waitFor("text:Blocked");
  expect(app.shows("label:+ Follow")).toBe(false);

  choose("Unblock account");
  await app.press("label:More options");
  await app.waitUntil(() => called("com.atproto.repo.deleteRecord").length === 1);
  expect(called("com.atproto.repo.deleteRecord")[0].body).toEqual({ repo: ALICE, collection: "app.bsky.graph.block", rkey: "blk1" });
  await app.waitFor("label:+ Follow");
});

test("Settings lists muted and blocked accounts", async () => {
  const { app } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.graph.getMutes": () => ({ mutes: [{ ...bob, viewer: { muted: true } }] }),
    "app.bsky.graph.getBlocks": () => ({ blocks: [{ did: "did:plc:eve", handle: "eve.test", displayName: "Eve" }] }),
  });
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Muted accounts");
  await app.waitFor("id:people-mutes >> text:Bob");
  await app.back();
  await app.press("label:Blocked accounts");
  await app.waitFor("id:people-blocks >> text:Eve");
});

test("save a post, see it in Saved posts, and remove it", async () => {
  const p = postBy(bob, 5, "Worth keeping");
  const { app, called } = await signedIn({
    "app.bsky.feed.getTimeline": () => ({ feed: [p] }),
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.bookmark.createBookmark": () => ({}),
    "app.bsky.bookmark.deleteBookmark": () => ({}),
    "app.bsky.bookmark.getBookmarks": () => ({
      bookmarks: [
        { subject: { uri: p.post.uri, cid: p.post.cid }, item: { ...p.post, viewer: { bookmarked: true } } },
        { subject: { uri: "at://x/app.bsky.feed.post/gone", cid: "y" }, item: { $type: "app.bsky.feed.defs#notFoundPost", uri: "at://x/app.bsky.feed.post/gone" } },
      ],
    }),
  });
  await app.waitFor("text:Worth keeping");
  await app.press("id:following-feed >> label:Save post >> nth=0");
  await app.waitUntil(() => called("app.bsky.bookmark.createBookmark").length === 1);
  expect(called("app.bsky.bookmark.createBookmark")[0].body).toEqual({ uri: p.post.uri, cid: p.post.cid });
  await app.waitFor("id:following-feed >> label:Remove from saved posts");

  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Saved posts");
  await app.waitFor("id:saved >> text:Worth keeping");
  expect(app.count("id:saved >> label:More options")).toBe(1);
  await app.press("id:saved >> label:Remove from saved posts");
  await app.waitUntil(() => called("app.bsky.bookmark.deleteBookmark").length === 1);
  expect(called("app.bsky.bookmark.deleteBookmark")[0].body).toEqual({ uri: p.post.uri });
});

test("Appearance: dark, light or the system's, kept across launches", async () => {
  const handlers = { "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }) };
  const { app } = await signedIn(handlers);
  const bg = () => app.viewStyle("id:look-default")?.backgroundColor;
  const light = bg();
  await app.press("label:Profile");
  await app.press("label:Settings");
  app.onDialog((d) => (d.title === "Appearance" ? "Dark" : null));
  await app.press("label:Appearance");
  await app.waitUntil(() => app.storage()["bsky.appearance"] === "dark");
  expect(app.texts()).toContain("Dark");
  expect(bg()).not.toBe(light);

  const again = await signedIn(handlers, { storage: { "bsky.appearance": "dark" } });
  await again.app.waitUntil(() => again.app.viewStyle("id:look-default")?.backgroundColor === bg());
  app.onDialog((d) => (d.title === "Appearance" ? "System" : null));
  await app.press("label:Appearance");
  await app.waitUntil(() => bg() === light);
  expect(app.storage()["bsky.appearance"]).toBe("system");
});

// ---- Home: the account's pinned feeds ----

const savedFeeds = (items: { type: string; value: string; pinned: boolean }[]) => ({
  preferences: [
    { $type: "app.bsky.actor.defs#adultContentPref", enabled: false },
    { $type: "app.bsky.actor.defs#savedFeedsPrefV2", items: items.map((i, n) => ({ id: `id${n}`, ...i })) },
  ],
});
const CATS = "at://did:plc:feeds/app.bsky.feed.generator/cats";
const ART = "at://did:plc:feeds/app.bsky.feed.generator/art";

test("Home shows the pinned feeds in the account's order, each loading its own feed", async () => {
  const { app, called } = await signedIn({
    "app.bsky.actor.getPreferences": () =>
      savedFeeds([
        { type: "feed", value: CATS, pinned: true },
        { type: "timeline", value: "following", pinned: true },
        { type: "feed", value: ART, pinned: false },
        { type: "list", value: "at://did:plc:feeds/app.bsky.graph.list/l1", pinned: true },
      ]),
    "app.bsky.feed.getFeedGenerators": (q) => ({
      feeds: q.getAll("feeds").map((uri) => ({ uri, cid: "c", did: "did:web:feeds", creator: bob, displayName: uri === CATS ? "Cats" : "Art" })),
    }),
    "app.bsky.feed.getFeed": (q) => ({ feed: q.get("feed") === CATS ? [postBy(bob, 1, "A cat")] : [] }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 2, "From people I follow")] }),
    "app.bsky.graph.getList": () => ({ status: 400, error: "InvalidRequest", message: "List not found" }),
  });
  await app.waitFor("label:Cats");
  expect(called("app.bsky.feed.getFeedGenerators")[0].q.getAll("feeds")).toEqual([CATS]);
  // Only pinned feeds and the timeline, in order; a list that doesn't load is dropped.
  const tabs = app.accessibility()!;
  const labels: string[] = [];
  const walk = (n: typeof tabs) => {
    if (n.role === "tab" && ["Cats", "Following", "Art", "Discover"].includes(n.label ?? "")) labels.push(n.label!);
    n.children.forEach(walk);
  };
  walk(tabs);
  expect(labels).toEqual(["Cats", "Following"]);
  await app.waitFor(`id:feed-${CATS} >> text:A cat`);
  await app.press("label:Following");
  await app.waitFor("id:following-feed >> text:From people I follow");
});

test("Home falls back to Following and Discover when preferences don't load", async () => {
  const { app } = await signedIn({
    "app.bsky.actor.getPreferences": () => ({ status: 502, error: "UpstreamFailure" }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 2, "Timeline post")] }),
  });
  await app.waitFor("id:following-feed >> text:Timeline post");
  expect(app.shows("label:Discover")).toBe(true);
});

test("edit profile: name and bio saved over the current record, keeping its avatar", async () => {
  let profile = { ...me, description: "Old bio", followersCount: 0, followsCount: 0, postsCount: 0 };
  const avatar = { $type: "blob", ref: { $link: "bafkavatar" }, mimeType: "image/jpeg", size: 1000 };
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => profile,
    "com.atproto.repo.getRecord": () => ({
      uri: `at://${ALICE}/app.bsky.actor.profile/self`,
      cid: "cid-profile-1",
      value: { $type: "app.bsky.actor.profile", displayName: "Alice", description: "Old bio", avatar },
    }),
    "com.atproto.repo.putRecord": (_, b) => {
      profile = { ...profile, displayName: b.record.displayName, description: b.record.description };
      return { uri: `at://${ALICE}/app.bsky.actor.profile/self`, cid: "cid-profile-2" };
    },
  });
  await app.press("label:Profile");
  await app.press("label:Edit profile");
  expect(app.value("id:display-name")).toBe("Alice");
  expect(app.value("id:description")).toBe("Old bio");
  await app.clear("id:display-name");
  await app.type("id:display-name", "Alice A.");
  await app.clear("id:description");
  await app.type("id:description", "New bio");
  await app.press("label:Save changes");
  await app.waitUntil(() => called("com.atproto.repo.putRecord").length === 1);
  expect(called("com.atproto.repo.putRecord")[0].body).toEqual({
    repo: ALICE,
    collection: "app.bsky.actor.profile",
    rkey: "self",
    record: { $type: "app.bsky.actor.profile", displayName: "Alice A.", description: "New bio", avatar },
    swapRecord: "cid-profile-1",
  });
  await app.waitFor("text:Profile updated");
  await app.waitFor("text:New bio");
});

test("edit profile: a bio over 256 characters can't be saved", async () => {
  const { app } = await signedIn({ "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }) });
  await app.press("label:Profile");
  await app.press("label:Edit profile");
  await app.type("id:description", "x".repeat(257));
  expect(app.enabled("label:Save changes")).toBe(false);
  expect(app.texts()).toContain("257/256");
});

test("signed out, Settings is reachable from the sign-in screen (appearance without an account)", async () => {
  const app = await open("./App.tsx", { network, platform: "linux" });
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
  await app.press("label:Settings");
  await app.waitFor("label:Appearance");
  expect(app.shows("label:Sign out")).toBe(false);
  expect(app.shows("label:Saved posts")).toBe(false);
  app.onDialog((d) => (d.title === "Appearance" ? "Dark" : null));
  await app.press("label:Appearance");
  await app.waitUntil(() => app.storage()["bsky.appearance"] === "dark");
});

// ---- Following feed preferences ----

test("tuneTimeline applies the Following feed's filters as the official app does", async () => {
  const { tuneTimeline, FEED_VIEW } = await import("./src/prefs");
  const carol = { did: "did:plc:carol", handle: "carol.test", viewer: {} };
  const followed = { ...bob, viewer: { following: "at://x/app.bsky.graph.follow/1" } };
  const plain = postBy(bob, 1);
  const repost = { ...postBy(bob, 2), reason: { $type: "app.bsky.feed.defs#reasonRepost", by: carol } };
  const quote = { post: { ...postBy(bob, 3).post, embed: { $type: "app.bsky.embed.record#view", record: { $type: "x", uri: "at://q" } } } };
  const replyTo = (to: object, i: number) => {
    const parent = { ...postBy(to as typeof me, 90 + i).post };
    const p = postBy(bob, i);
    return { post: { ...p.post, record: { ...p.post.record, reply: { root: { uri: parent.uri, cid: "c" }, parent: { uri: parent.uri, cid: "c" } } } }, reply: { root: parent, parent } };
  };
  const toFollowed = replyTo(followed, 4);
  const toStranger = replyTo(carol, 5);
  const toMe = replyTo(me, 6);
  const all = [plain, repost, quote, toFollowed, toStranger, toMe] as never[];
  const uris = (l: { post: { uri: string } }[]) => l.map((i) => i.post.uri.split("/").pop());

  expect(uris(tuneTimeline(all, { $type: FEED_VIEW, feed: "home" }, ALICE))).toEqual(["p1", "p2", "p3", "p4", "p6"]);
  expect(uris(tuneTimeline(all, { $type: FEED_VIEW, feed: "home", hideRepliesByUnfollowed: false }, ALICE))).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
  expect(uris(tuneTimeline(all, { $type: FEED_VIEW, feed: "home", hideReplies: true, hideReposts: true, hideQuotePosts: true }, ALICE))).toEqual(["p1"]);
});

test("Following feed preferences are saved with the account's other preferences, and the feed follows them", async () => {
  let prefs: object[] = savedFeeds([{ type: "timeline", value: "following", pinned: true }]).preferences;
  const repost = { ...postBy(bob, 2, "A repost"), reason: { $type: "app.bsky.feed.defs#reasonRepost", by: bob } };
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.actor.getPreferences": () => ({ preferences: prefs }),
    "app.bsky.actor.putPreferences": (_, b) => {
      prefs = b.preferences;
      return {};
    },
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 1, "An original"), repost] }),
  });
  await app.waitFor("id:following-feed >> text:A repost");
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Following feed preferences");
  await app.press("label:Show reposts");
  await app.waitUntil(() => called("app.bsky.actor.putPreferences").length === 1);
  const put = called("app.bsky.actor.putPreferences")[0].body.preferences;
  expect(put).toContainEqual({ $type: "app.bsky.actor.defs#feedViewPref", feed: "home", hideReposts: true });
  expect(put).toContainEqual({ $type: "app.bsky.actor.defs#adultContentPref", enabled: false });
  expect(put.filter((p: { $type: string }) => p.$type === "app.bsky.actor.defs#savedFeedsPrefV2")).toHaveLength(1);
  await app.press("label:Home");
  await app.waitFor("id:following-feed >> text:An original");
  await app.waitUntil(() => !app.shows("id:following-feed >> text:A repost"));
});

test("thread replies follow the account's sort preference, and changing it is saved", async () => {
  const at = (min: number) => new Date(Date.UTC(2026, 0, 1, 0, min)).toISOString();
  const reply = (i: number, min: number, likes: number) => {
    const p = postBy(bob, i, `Reply ${i}`).post;
    return { $type: "app.bsky.feed.defs#threadViewPost", post: { ...p, likeCount: likes, record: { ...p.record, createdAt: at(min) } }, replies: [] };
  };
  const root = postBy(bob, 1, "Root post");
  let prefs: object[] = [{ $type: "app.bsky.actor.defs#threadViewPref", sort: "oldest" }];
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.actor.getPreferences": () => ({ preferences: prefs }),
    "app.bsky.actor.putPreferences": (_, b) => {
      prefs = b.preferences;
      return {};
    },
    "app.bsky.feed.getTimeline": () => ({ feed: [root] }),
    "app.bsky.feed.getPostThread": () => ({
      thread: { $type: "app.bsky.feed.defs#threadViewPost", post: root.post, replies: [reply(11, 30, 9), reply(12, 10, 1), reply(13, 20, 5)] },
    }),
  });
  const order = () => app.texts().filter((t) => /^Reply \d+$/.test(t));
  await app.press("id:following-feed >> text:Root post");
  await app.waitFor("text:Reply 11");
  expect(order()).toEqual(["Reply 12", "Reply 13", "Reply 11"]);
  await app.back();

  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Thread preferences");
  await app.press("label:Most-liked replies first");
  await app.waitUntil(() => called("app.bsky.actor.putPreferences").length === 1);
  expect(called("app.bsky.actor.putPreferences")[0].body.preferences).toEqual([{ $type: "app.bsky.actor.defs#threadViewPref", sort: "most-likes" }]);

  await app.press("label:Home");
  await app.press("id:following-feed >> text:Root post");
  await app.waitFor("text:Reply 11");
  expect(order()).toEqual(["Reply 11", "Reply 13", "Reply 12"]);
});

// ---- languages ----

test("custom feeds keep posts in the user's languages (declared language only; a page is never emptied)", async () => {
  const { preferredLanguageOnly } = await import("./src/languages");
  const inLang = (i: number, langs?: string[]) => {
    const p = postBy(bob, i);
    return { post: { ...p.post, record: { ...p.post.record, ...(langs ? { langs } : {}) } } };
  };
  const items = [inLang(1, ["en-US"]), inLang(2, ["ja"]), inLang(3), inLang(4, ["ja", "en"]), inLang(5, ["zh"])] as never[];
  const uris = (l: { post: { uri: string } }[]) => l.map((i) => i.post.uri.split("/").pop());
  expect(uris(preferredLanguageOnly(items, ["en"]))).toEqual(["p1", "p3", "p4"]);
  expect(uris(preferredLanguageOnly(items, ["ja", "zh"]))).toEqual(["p2", "p3", "p4", "p5"]);
  expect(uris(preferredLanguageOnly([inLang(2, ["ja"])] as never[], ["en"]))).toEqual(["p2"]);
});

test("languages: feeds ask in the content languages, posts are tagged with the post language, kept across launches", async () => {
  const seen: string[] = [];
  const routes = {
    "GET https://public.api.bsky.app/xrpc/app.bsky.feed.getFeed*": (r: Req) => {
      seen.push(hdr(r, "Accept-Language") ?? "");
      return { status: 200, body: { feed: [post(1)] } };
    },
  };
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await app.waitFor("text:Hello from post 1 #nsh");
  expect(seen[0]).toBe("en");
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Languages");
  await app.press(`label:${(await import("./src/languages")).languageName("ja")}`);
  await app.press(`label:Post in ${(await import("./src/languages")).languageName("ja")}`);
  await app.waitUntil(() => JSON.parse(app.storage()["bsky.languages"] ?? "{}").post === "ja");
  expect(JSON.parse(app.storage()["bsky.languages"])).toEqual({ content: ["en", "ja"], post: "ja" });
  await app.waitUntil(() => seen.at(-1) === "en,ja");

  // Signed in, after a restart: a new post is tagged ja.
  const { app: again, called } = await signedIn(
    { "com.atproto.repo.createRecord": () => ({ uri: `at://${ALICE}/app.bsky.feed.post/new`, cid: "n" }) },
    { storage: { "bsky.languages": app.storage()["bsky.languages"] } },
  );
  await again.press("label:New post");
  await again.type("id:composer-input", "こんにちは");
  await again.press("label:Post");
  await again.waitUntil(() => called("com.atproto.repo.createRecord").length === 1);
  expect(called("com.atproto.repo.createRecord")[0].body.record).toMatchObject({ text: "こんにちは", langs: ["ja"] });
});

// ---- muted words ----

test("hitsMutedWord: words as words, phrases and no-space languages anywhere, tags, following exclusion, expiry", async () => {
  const { hitsMutedWord } = await import("./src/prefs");
  const p = (text: string, extra: object = {}, author: object = bob) => ({ ...postBy(author as typeof me, 1, text).post, ...extra });
  const w = (value: string, more: object = {}) => ({ value, targets: ["content", "tag"] as ("content" | "tag")[], ...more });
  expect(hitsMutedWord(p("I love Spoilers!"), [w("spoilers")])).toBe(true);
  expect(hitsMutedWord(p("no spoilerish words"), [w("spoilers")])).toBe(false);
  expect(hitsMutedWord(p("the season finale tonight"), [w("season finale")])).toBe(true);
  expect(hitsMutedWord(p("今日はネタバレなし"), [w("ネタバレ")])).toBe(true);
  const tagged = p("see this", { record: { text: "see this", createdAt: "", facets: [{ index: { byteStart: 0, byteEnd: 1 }, features: [{ $type: "app.bsky.richtext.facet#tag", tag: "Politics" }] }] } });
  expect(hitsMutedWord(tagged, [w("politics", { targets: ["tag"] })])).toBe(true);
  expect(hitsMutedWord(p("politics talk"), [w("politics", { targets: ["tag"] })])).toBe(false);
  const followed = { ...bob, viewer: { following: "at://f" } };
  expect(hitsMutedWord(p("spoilers", {}, followed), [w("spoilers", { actorTarget: "exclude-following" })])).toBe(false);
  expect(hitsMutedWord(p("spoilers", {}, me), [w("spoilers")], ALICE)).toBe(false);
});

test("muted words: added in Settings, saved to the account, hidden from Home", async () => {
  let prefs: object[] = [{ $type: "app.bsky.actor.defs#mutedWordsPref", items: [{ value: "old", targets: ["content", "tag"], expiresAt: "2000-01-01T00:00:00Z" }] }];
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.actor.getPreferences": () => ({ preferences: prefs }),
    "app.bsky.actor.putPreferences": (_, b) => {
      prefs = b.preferences;
      return {};
    },
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 1, "Big spoilers ahead"), postBy(bob, 2, "Nice weather")] }),
  });
  await app.waitFor("text:Big spoilers ahead");
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Muted words & tags");
  // An expired word no longer shows.
  expect(app.shows("text:old")).toBe(false);
  await app.type("id:muted-word", "Spoilers");
  await app.press("label:Add");
  await app.waitUntil(() => called("app.bsky.actor.putPreferences").length === 1);
  expect(called("app.bsky.actor.putPreferences")[0].body.preferences).toEqual([
    {
      $type: "app.bsky.actor.defs#mutedWordsPref",
      items: [
        { value: "old", targets: ["content", "tag"], expiresAt: "2000-01-01T00:00:00Z" },
        { value: "Spoilers", targets: ["content", "tag"], actorTarget: "all" },
      ],
    },
  ]);
  await app.waitFor("label:Remove Spoilers");
  await app.press("label:Home");
  await app.waitFor("text:Nice weather");
  await app.waitUntil(() => !app.shows("text:Big spoilers ahead"));
});

test("Home: a pinned list is a tab of its members' posts", async () => {
  const LIST = "at://did:plc:alice/app.bsky.graph.list/friends";
  const { app, called } = await signedIn({
    "app.bsky.actor.getPreferences": () =>
      savedFeeds([
        { type: "timeline", value: "following", pinned: true },
        { type: "list", value: LIST, pinned: true },
      ]),
    "app.bsky.graph.getList": (q) => ({ list: { uri: q.get("list"), name: "Close friends" }, items: [] }),
    "app.bsky.feed.getListFeed": () => ({ feed: [postBy(bob, 3, "Posted by a friend")] }),
    "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 2, "Timeline post")] }),
  });
  await app.waitFor("label:Close friends");
  expect(called("app.bsky.feed.getFeedGenerators").length).toBe(0);
  await app.press("label:Close friends");
  await app.waitFor(`id:list-${LIST} >> text:Posted by a friend`);
  expect(called("app.bsky.feed.getListFeed")[0].q.get("list")).toBe(LIST);
});

test("language names fall back to a name table where Intl.DisplayNames is missing", async () => {
  const { languageName } = await import("./src/languages");
  const saved = Object.getOwnPropertyDescriptor(Intl, "DisplayNames");
  Object.defineProperty(Intl, "DisplayNames", { value: undefined, configurable: true });
  try {
    expect(languageName("en")).toBe("English");
    expect(languageName("zh")).toBe("Chinese");
    expect(languageName("th")).toBe("Thai");
    expect(languageName("xx")).toBe("xx");
  } finally {
    if (saved) Object.defineProperty(Intl, "DisplayNames", saved);
  }
});

test("narrow windows: no New post FAB over Settings and its pages", async () => {
  const app = await open("./App.tsx", { network: {}, platform: "linux", width: 500, height: 800 });
  await app.waitFor("label:New post");
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.waitFor("text:Languages");
  await app.waitUntil(() => !app.shows("label:New post"));
  await app.press("label:Languages");
  await app.waitFor("id:languages");
  expect(app.shows("label:New post")).toBe(false);
  await app.back();
  await app.back();
  await app.waitFor("label:New post");
});

test("parseRounding: hyprctl getoption as JSON or plain text; no value for 'no such option'", async () => {
  const { parseRounding } = await import("./src/omarchy");
  expect(parseRounding('{"option": "decoration:rounding", "int": 20, "set": true }')).toBe(20);
  expect(parseRounding('{"option": "decoration.rounding", "int": 8, "set": false }')).toBe(8);
  expect(parseRounding("int: 20\nset: true\n")).toBe(20);
  expect(parseRounding("no such option")).toBe(undefined);
  expect(parseRounding("unknown request")).toBe(undefined);
  expect(parseRounding("")).toBe(undefined);
});

test("keptRounding: a failed rounding read keeps the last good value, 0 only before any good read", async () => {
  const { keptRounding, resetRounding } = await import("./src/omarchy");
  resetRounding();
  expect(keptRounding(undefined, undefined)).toBe(0);
  expect(keptRounding(20, undefined)).toBe(20);
  expect(keptRounding(undefined, 20)).toBe(20);
  expect(keptRounding(0, 20)).toBe(0);
});

// ---- lists ----

const LISTA = "at://did:plc:bob/app.bsky.graph.list/friends";
const listView = (purpose: string, name = "Close friends") => ({
  uri: purpose.endsWith("modlist") ? "at://did:plc:bob/app.bsky.graph.list/blocklist" : LISTA,
  cid: "cl",
  name,
  purpose,
  creator: bob,
  description: "People I like",
  listItemCount: 2,
});

test("profile Lists tab opens a list page: header and the members' posts", async () => {
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.feed.getAuthorFeed": () => ({ feed: [] }),
    "app.bsky.graph.getLists": () => ({ lists: [listView("app.bsky.graph.defs#curatelist")] }),
    "app.bsky.graph.getList": (q) => ({ list: listView("app.bsky.graph.defs#curatelist"), items: [], uri: q.get("list") }),
    "app.bsky.feed.getListFeed": () => ({ feed: [postBy(bob, 7, "Post by a list member")] }),
  });
  await app.press("label:Profile");
  await app.press("label:Lists");
  await app.waitFor("label:List Close friends");
  expect(called("app.bsky.graph.getLists")[0].q.get("actor")).toBe(ALICE);
  await app.press("label:List Close friends");
  await app.waitFor("id:list-page >> text:Post by a list member");
  expect(app.shows("text:People I like")).toBe(true);
  expect(app.shows("text:2 accounts")).toBe(true);
  expect(called("app.bsky.feed.getListFeed")[0].q.get("list")).toBe(LISTA);
  await app.back();
  await app.waitFor("label:List Close friends");
});

test("a moderation list's page shows its members, not posts", async () => {
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.feed.getAuthorFeed": () => ({ feed: [] }),
    "app.bsky.graph.getLists": () => ({ lists: [listView("app.bsky.graph.defs#modlist", "Spammers")] }),
    "app.bsky.graph.getList": () => ({
      list: listView("app.bsky.graph.defs#modlist", "Spammers"),
      items: [{ uri: "at://x", subject: { ...bob, displayName: "Spammy Bob" } }],
    }),
  });
  await app.press("label:Profile");
  await app.press("label:Lists");
  await app.press("label:Moderation list Spammers");
  await app.waitFor("id:list-page >> text:Spammy Bob");
  expect(called("app.bsky.feed.getListFeed").length).toBe(0);
});

// ---- feeds ----

test("Feeds: saved feeds and lists, suggested feeds; a feed page likes, saves, pins and unsaves", async () => {
  const NEW = "at://did:plc:feeds/app.bsky.feed.generator/news";
  const gen = (uri: string, name: string) => ({ uri, cid: `c-${name}`, did: "did:web:feeds", creator: bob, displayName: name, description: `About ${name}`, likeCount: 5 });
  let prefs: object[] = savedFeeds([
    { type: "timeline", value: "following", pinned: true },
    { type: "feed", value: CATS, pinned: true },
  ]).preferences;
  const { app, called } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.feed.getAuthorFeed": () => ({ feed: [] }),
    "app.bsky.actor.getPreferences": () => ({ preferences: prefs }),
    "app.bsky.actor.putPreferences": (_, b) => {
      prefs = b.preferences;
      return {};
    },
    "app.bsky.feed.getFeedGenerators": (q) => ({ feeds: q.getAll("feeds").map((u) => gen(u, u === CATS ? "Cats" : "News")) }),
    "app.bsky.feed.getSuggestedFeeds": () => ({ feeds: [gen(NEW, "News")] }),
    "app.bsky.feed.getFeedGenerator": (q) => ({ view: gen(q.get("feed")!, "News"), isOnline: true, isValid: true }),
    "app.bsky.feed.getFeed": () => ({ feed: [postBy(bob, 4, "A news post")] }),
    "app.bsky.feed.getTimeline": () => ({ feed: [] }),
    "com.atproto.repo.createRecord": () => ({ uri: `at://${ALICE}/app.bsky.feed.like/l1`, cid: "l1" }),
    "com.atproto.repo.deleteRecord": () => ({}),
  });
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Feeds");
  await app.waitFor("label:Feed Cats");
  expect(app.shows("text:Pinned")).toBe(true);
  await app.press("label:Feed News");
  await app.waitFor("id:feed-page >> text:A news post");
  expect(app.shows("text:About News")).toBe(true);

  await app.press("label:Like feed");
  await app.waitFor("label:Unlike feed");
  expect(called("com.atproto.repo.createRecord")[0].body.record).toMatchObject({ subject: { uri: NEW, cid: "c-News" } });

  await app.press("label:Save feed");
  await app.waitFor("label:Remove feed");
  const saved = () => (prefs.find((p: any) => p.$type.endsWith("savedFeedsPrefV2")) as any).items;
  expect(saved().map((i: any) => [i.value, i.pinned])).toEqual([["following", true], [CATS, true], [NEW, false]]);
  expect(saved()[2].id).toMatch(/^[2-7a-z]{13}$/);

  await app.press("label:Pin feed");
  await app.waitFor("label:Unpin feed");
  expect(saved()[2].pinned).toBe(true);
  // The other preferences stay as they were.
  expect(prefs.some((p: any) => p.$type.endsWith("adultContentPref"))).toBe(true);

  await app.press("label:Remove feed");
  await app.waitFor("label:Save feed");
  expect(saved().map((i: any) => i.value)).toEqual(["following", CATS]);
});

test("Home: pinning a feed adds its tab without a restart", async () => {
  const NEW = "at://did:plc:feeds/app.bsky.feed.generator/news";
  let prefs: object[] = savedFeeds([{ type: "timeline", value: "following", pinned: true }]).preferences;
  const { app } = await signedIn({
    "app.bsky.actor.getProfile": () => ({ ...me, followersCount: 0, followsCount: 0, postsCount: 0 }),
    "app.bsky.feed.getAuthorFeed": () => ({ feed: [] }),
    "app.bsky.actor.getPreferences": () => ({ preferences: prefs }),
    "app.bsky.actor.putPreferences": (_, b) => {
      prefs = b.preferences;
      return {};
    },
    "app.bsky.feed.getFeedGenerators": (q) => ({ feeds: q.getAll("feeds").map((u) => ({ uri: u, cid: "c", did: "did:web:f", creator: bob, displayName: "News" })) }),
    "app.bsky.feed.getFeedGenerator": () => ({ view: { uri: NEW, cid: "c", did: "did:web:f", creator: bob, displayName: "News" } }),
    "app.bsky.feed.getSuggestedFeeds": () => ({ feeds: [{ uri: NEW, cid: "c", did: "did:web:f", creator: bob, displayName: "News" }] }),
    "app.bsky.feed.getFeed": () => ({ feed: [] }),
    "app.bsky.feed.getTimeline": () => ({ feed: [] }),
  });
  await app.waitFor("id:following-feed");
  expect(app.shows("label:News")).toBe(false);
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.press("label:Feeds");
  await app.press("label:Feed News");
  await app.press("label:Save feed");
  await app.press("label:Pin feed");
  await app.waitFor("label:Unpin feed");
  await app.press("label:Home");
  await app.waitFor("label:News");
});

// ---- OAuth localhost development client ----

test("localhost client_id: http://localhost with no port or path, loopback redirect and scope as query", async () => {
  const o = await import("./src/oauth");
  expect(o.localhostClientId()).toBe(
    "http://localhost?redirect_uri=http%3A%2F%2F127.0.0.1%2Fcallback&scope=atproto%20transition%3Ageneric",
  );
  const u = new URL(o.localhostClientId());
  expect([u.protocol, u.hostname, u.port, u.pathname]).toEqual(["http:", "localhost", "", "/"]);
  expect(u.searchParams.get("redirect_uri")).toBe("http://127.0.0.1/callback");
});

test("localhost client: sign in with a loopback callback pasted from the browser, same client on refresh", async () => {
  const { routes, log } = oauthNetwork();
  const o = await import("./src/oauth");
  const app = await open("./App.tsx", {
    network: routes as never,
    platform: "linux",
    storage: { "bsky.oauthClient": "localhost" },
  });
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
  await app.type("id:handle", "alice.test");
  await app.press("label:Sign in with Bluesky");
  await app.waitFor("id:pasted-callback");
  const par = log.par[0];
  expect(par).toMatchObject({ client_id: o.localhostClientId(), redirect_uri: "http://127.0.0.1/callback", scope: "atproto transition:generic" });

  // The browser ends on the loopback address (a port may appear); the user pastes it.
  const q = new URLSearchParams({ state: par.state, iss: AUTH, code: "code-1" }).toString();
  await app.type("id:pasted-callback", `http://127.0.0.1:54321/callback?${q}`);
  await app.press("label:Complete sign-in");
  await app.waitUntil(() => !!app.storage()["bsky.session"]);
  const tokenReq = log.token.at(-1)!;
  expect(tokenReq).toMatchObject({ grant_type: "authorization_code", code: "code-1", redirect_uri: "http://127.0.0.1/callback", client_id: o.localhostClientId() });
  const s = JSON.parse(app.storage()["bsky.session"]);
  expect(s).toMatchObject({ did: ALICE, clientId: o.localhostClientId() });
});

test("localhost client: a pasted link from another attempt or a non-loopback address is refused", async () => {
  const { routes, log } = oauthNetwork();
  const app = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.oauthClient": "localhost" } });
  await app.press("label:Profile");
  await app.type("id:handle", "alice.test");
  await app.press("label:Sign in with Bluesky");
  await app.waitFor("id:pasted-callback");
  const state = log.par[0].state;
  await app.type("id:pasted-callback", `https://evil.test/callback?state=${state}&iss=${AUTH}&code=c`);
  await app.press("label:Complete sign-in");
  await app.waitFor("text:Paste the address the browser ended on (http://127.0.0.1/callback?…).");
  await app.clear("id:pasted-callback");
  await app.type("id:pasted-callback", `http://127.0.0.1/callback?state=other&iss=${AUTH}&code=c`);
  await app.press("label:Complete sign-in");
  await app.waitFor("text:That sign-in link is from another attempt");
  expect(log.token).toHaveLength(0);
  // The pending sign-in is still there for the right link.
  expect(Object.keys(app.storage())).toContain(`bsky.oauth.pending.${state}`);
});

test("Settings: the sign-in client switch picks the localhost development client and keeps it", async () => {
  const { routes, log } = oauthNetwork();
  const o = await import("./src/oauth");
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await app.press("label:Profile");
  await app.press("label:Settings");
  await app.waitFor("label:Sign-in client");
  expect(app.shows("text:Production (hosted metadata)")).toBe(true);
  app.onDialog((d) => (d.title === "Sign-in client" ? "Localhost development client" : null));
  await app.press("label:Sign-in client");
  await app.waitFor("text:Localhost development client");
  expect(app.storage()["bsky.oauthClient"]).toBe("localhost");

  // Back on the sign-in screen, the next sign-in uses the localhost client.
  await app.back();
  await app.type("id:handle", "alice.test");
  await app.press("label:Sign in with Bluesky");
  await app.waitFor("id:pasted-callback");
  expect(log.par[0].client_id).toBe(o.localhostClientId());
});

// ---- App Password sign-in ----

/** An account alice.test on pds.test that takes an App Password (bearer tokens), with the PDS answering bearer calls. */
function passwordNetwork(opts: { code?: boolean; wrongPassword?: boolean } = {}) {
  const { routes } = oauthNetwork();
  const log = { create: [] as any[], refresh: [] as Req[], deleted: [] as Req[], pds: [] as Req[] };
  const out = {
    ...routes,
    [`POST ${PDS}/xrpc/com.atproto.server.createSession`]: (r: Req) => {
      const body = JSON.parse(r.body!);
      log.create.push(body);
      if (opts.wrongPassword) return { status: 401, body: { error: "AuthenticationRequired", message: "Invalid identifier or password" } };
      if (opts.code && !body.authFactorToken) return { status: 401, body: { error: "AuthFactorTokenRequired", message: "A sign in code has been sent to your email address" } };
      return { status: 200, body: { accessJwt: "acc-1", refreshJwt: "ref-1", did: ALICE, handle: "alice.test" } };
    },
    [`POST ${PDS}/xrpc/com.atproto.server.refreshSession`]: (r: Req) => {
      log.refresh.push(r);
      return hdr(r, "Authorization") === "Bearer ref-1"
        ? { status: 200, body: { accessJwt: "acc-2", refreshJwt: "ref-2", did: ALICE, handle: "alice.test" } }
        : { status: 400, body: { error: "ExpiredToken", message: "Token has expired" } };
    },
    [`POST ${PDS}/xrpc/com.atproto.server.deleteSession`]: (r: Req) => {
      log.deleted.push(r);
      return { status: 200, body: {} };
    },
    [`GET ${PDS}/xrpc/*`]: (r: Req) => {
      log.pds.push(r);
      if (hdr(r, "Authorization") === "Bearer acc-old") return { status: 400, body: { error: "ExpiredToken", message: "Token has expired" } };
      const nsid = new URL(r.url).pathname.slice("/xrpc/".length);
      if (nsid === "app.bsky.notification.getUnreadCount") return { status: 200, body: { count: 2 } };
      if (nsid === "app.bsky.actor.getProfile") return { status: 200, body: { did: ALICE, handle: "alice.test", displayName: "Alice" } };
      return { status: 200, body: { feed: [], notifications: [] } };
    },
  };
  return { routes: out, log };
}

const toPasswordForm = async (app: Awaited<ReturnType<typeof open>>) => {
  await app.press("label:Profile");
  await app.waitFor("text:Sign in to Bluesky");
  await app.press("label:App Password");
  await app.waitFor("id:app-password");
};

test("App Password: createSession at the account's PDS, bearer calls, the session kept as kind password", async () => {
  const { routes, log } = passwordNetwork();
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await toPasswordForm(app);
  expect(app.shows("text:bsky.app/settings/app-passwords")).toBe(true);
  await app.type("id:identifier", "@Alice.test");
  await app.type("id:app-password", "abcd-efgh-ijkl-mnop");
  await app.press("label:Sign in");
  await app.waitUntil(() => !!app.storage()["bsky.session"]);
  expect(log.create[0]).toEqual({ identifier: "Alice.test", password: "abcd-efgh-ijkl-mnop" });
  expect(JSON.parse(app.storage()["bsky.session"])).toMatchObject({ kind: "password", did: ALICE, handle: "alice.test", pds: PDS, accessToken: "acc-1", refreshToken: "ref-1" });
  await app.waitFor("text:Signed in as @alice.test");
  await app.waitUntil(() => log.pds.some((r) => hdr(r, "Authorization") === "Bearer acc-1"));
  expect(log.pds.every((r) => !hdr(r, "DPoP"))).toBe(true);
});

test("App Password: an account with email 2FA asks for the code and sends it", async () => {
  const { routes, log } = passwordNetwork({ code: true });
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await toPasswordForm(app);
  await app.type("id:identifier", "alice.test");
  await app.type("id:app-password", "abcd-efgh-ijkl-mnop");
  await app.press("label:Sign in");
  await app.waitFor("id:email-code");
  await app.waitFor("text:Enter the code we emailed you");
  expect(app.storage()["bsky.session"]).toBeUndefined();
  await app.type("id:email-code", "ABCDE-12345");
  await app.press("label:Sign in");
  await app.waitUntil(() => !!app.storage()["bsky.session"]);
  expect(log.create[1]).toMatchObject({ identifier: "alice.test", authFactorToken: "ABCDE-12345" });
});

test("App Password: a wrong password shows an error and signs nothing in", async () => {
  const { routes } = passwordNetwork({ wrongPassword: true });
  const app = await open("./App.tsx", { network: routes as never, platform: "linux" });
  await toPasswordForm(app);
  await app.type("id:identifier", "alice.test");
  await app.type("id:app-password", "nope");
  await app.press("label:Sign in");
  await app.waitFor("text:Wrong handle or App Password");
  expect(app.storage()["bsky.session"]).toBeUndefined();
});

test("App Password: an email address signs in at the bsky.social entryway", async () => {
  const seen: string[] = [];
  const { routes } = passwordNetwork();
  const app = await open("./App.tsx", {
    network: {
      ...routes,
      "POST https://bsky.social/xrpc/com.atproto.server.createSession": (r: Req) => {
        seen.push(JSON.parse(r.body!).identifier);
        return { status: 200, body: { accessJwt: "acc-1", refreshJwt: "ref-1", did: ALICE, handle: "alice.test" } };
      },
    } as never,
    platform: "linux",
  });
  await toPasswordForm(app);
  await app.type("id:identifier", "alice@example.com");
  await app.type("id:app-password", "abcd-efgh-ijkl-mnop");
  await app.press("label:Sign in");
  await app.waitUntil(() => !!app.storage()["bsky.session"]);
  expect(seen).toEqual(["alice@example.com"]);
  // The calls then go to the account's PDS, found from its DID.
  expect(JSON.parse(app.storage()["bsky.session"]).pds).toBe(PDS);
});

test("App Password: an expired access token is refreshed once with the refresh token and the call retried", async () => {
  const { routes, log } = passwordNetwork();
  const stored = JSON.stringify({ kind: "password", did: ALICE, handle: "alice.test", pds: PDS, service: PDS, accessToken: "acc-old", refreshToken: "ref-1" });
  const app = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.session": stored } });
  await app.waitUntil(() => JSON.parse(app.storage()["bsky.session"] ?? "{}").accessToken === "acc-2");
  expect(log.refresh.length).toBe(1);
  expect(hdr(log.refresh[0], "Authorization")).toBe("Bearer ref-1");
  expect(JSON.parse(app.storage()["bsky.session"]).refreshToken).toBe("ref-2");
  await app.waitUntil(() => log.pds.some((r) => hdr(r, "Authorization") === "Bearer acc-2"));
});

test("App Password: a refused refresh signs out; sign out calls deleteSession", async () => {
  const { routes, log } = passwordNetwork();
  const dead = JSON.stringify({ kind: "password", did: ALICE, handle: "alice.test", pds: PDS, service: PDS, accessToken: "acc-old", refreshToken: "ref-dead" });
  const a = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.session": dead } });
  await a.waitUntil(() => a.storage()["bsky.session"] === undefined);

  const live = JSON.stringify({ kind: "password", did: ALICE, handle: "alice.test", pds: PDS, service: PDS, accessToken: "acc-1", refreshToken: "ref-1" });
  const b = await open("./App.tsx", { network: routes as never, platform: "linux", storage: { "bsky.session": live } });
  b.onDialog((d) => (d.title === "Sign out?" ? "Sign out" : null));
  await b.press("label:Profile");
  await b.press("label:Settings");
  await b.press("label:Sign out");
  await b.waitUntil(() => b.storage()["bsky.session"] === undefined);
  await b.waitUntil(() => log.deleted.length === 1);
  expect(hdr(log.deleted[0], "Authorization")).toBe("Bearer ref-1");
});

// ---- deck layout (desktops, wide windows) ----

test("deck: switching from the sidebar shows the default columns, signed out Discover loads and Following asks to sign in", async () => {
  const app = await open("./App.tsx", { network, platform: "linux", width: 1400, height: 800 });
  await app.press("id:deck-layout");
  await app.waitFor("id:deck");
  expect(app.texts()).toContain("Following");
  expect(app.texts()).toContain("Notifications");
  await app.waitFor("text:Hello from post 1 #nsh");
  expect(app.texts()).toContain("Sign in to Bluesky");
  expect(app.storage()["bsky.layout"]).toBe("deck");
});

test("deck: columns load the account's timeline and notifications; a post opens in the detail window", async () => {
  const thread = { thread: { $type: "app.bsky.feed.defs#threadViewPost", post: postBy(bob, 7, "Thread root by Bob").post, replies: [] } };
  const { app, called } = await signedIn(
    {
      "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 7, "Thread root by Bob")] }),
      "app.bsky.notification.listNotifications": () => ({
        notifications: [{ uri: "at://did:plc:bob/app.bsky.graph.follow/f1", cid: "f", author: bob, reason: "follow", record: {}, isRead: false, indexedAt: new Date().toISOString() }],
      }),
      "app.bsky.feed.getPostThread": () => thread,
    },
    { storage: { "bsky.layout": "deck" } },
  );
  await app.setViewport(1400, 800);
  await app.waitFor("id:deck");
  await app.waitFor("text:Thread root by Bob");
  await app.waitUntil(() => called("app.bsky.notification.listNotifications").length > 0);
  await app.press("text:Thread root by Bob >> nth=0");
  await app.waitUntil(() => called("app.bsky.feed.getPostThread").length > 0);
  await app.waitFor("id:detail");
  expect(app.windowIds()).toContain("detail");
  // The columns stay where they were.
  expect(app.shows("id:deck")).toBe(true);
});

test("deck: add, move and remove columns; the columns are kept across launches", async () => {
  const app = await open("./App.tsx", { network, platform: "linux", width: 1400, height: 800, storage: { "bsky.layout": "deck" } });
  await app.waitFor("id:deck");
  await app.press("id:rail-add");
  await app.press("role:menuitem[Search]");
  const saved = () => JSON.parse(app.storage()["bsky.deck.columns"] ?? "[]") as { id: string; kind: string }[];
  await app.waitUntil(() => saved().length === 4);
  expect(saved().map((c) => c.kind)).toEqual(["timeline", "notifications", "feed", "search"]);
  const search = saved()[3].id;
  await app.press(`id:menu-${search}`);
  await app.press("role:menuitem[Move left]");
  expect(saved().map((c) => c.kind)).toEqual(["timeline", "notifications", "search", "feed"]);
  await app.press(`id:width-${search}`);
  expect(saved().find((c) => c.id === search)).toMatchObject({ width: "L" });
  await app.press(`id:menu-${search}`);
  await app.press("role:menuitem[Remove column]");
  expect(saved().map((c) => c.kind)).toEqual(["timeline", "notifications", "feed"]);

  const again = await open("./App.tsx", { network, platform: "linux", width: 1400, height: 800, storage: app.storage() });
  await again.waitFor("id:deck");
  expect(again.count("id:rail >> role:button")).toBeGreaterThan(0);
  expect(again.shows(`id:col-${saved()[0].id}`)).toBe(true);
});

test("deck: a narrow window shows the classic layout and keeps the choice; phones never show the deck", async () => {
  const app = await open("./App.tsx", { network, platform: "linux", width: 1400, height: 800, storage: { "bsky.layout": "deck" } });
  await app.waitFor("id:deck");
  await app.setViewport(700, 800);
  await app.waitUntil(() => !app.shows("id:deck"));
  await app.waitFor("text:Hello from post 1 #nsh");
  expect(app.storage()["bsky.layout"]).toBe("deck");
  await app.setViewport(1400, 800);
  await app.waitFor("id:deck");

  const phone = await open("./App.tsx", { network, platform: "android", storage: { "bsky.layout": "deck" } });
  await phone.waitFor("text:Hello from post 1 #nsh");
  expect(phone.shows("id:deck")).toBe(false);
});

test("a maximized window centers the sidebar and the column together", async () => {
  const app = await open("./App.tsx", { network, platform: "linux", width: 1800, height: 1000 });
  await app.waitFor("text:Hello from post 1 #nsh");
  // Sidebar (244pt) and column (680pt) are 924pt together: they start at (1800 - 924) / 2 = 438, the tab 12pt inside.
  expect(Math.round(app.layout("label:Home")!.x)).toBe(450);
});

// ---- composer: pasted images, quotes ----

const BLOB = { $type: "blob", ref: { $link: "bafkreiimage" }, mimeType: "image/png", size: 2313 };
const posting = {
  "app.bsky.feed.getTimeline": () => ({ feed: [postBy(bob, 1, "Quote me")] }),
  "com.atproto.repo.uploadBlob": () => ({ blob: BLOB }),
  "com.atproto.repo.createRecord": () => ({ uri: `at://${ALICE}/app.bsky.feed.post/new`, cid: "n" }),
};

test("composer: a pasted image is uploaded and posted as an images embed with its size", async () => {
  const { app, called } = await signedIn(posting);
  await app.waitFor("text:Quote me");
  await app.press("label:New post");
  await app.waitFor("id:composer-input");
  await app.paste("id:composer-input", { files: ["testdata/pasted.png"] });
  await app.waitFor("id:composer-images");
  await app.type("id:composer-input", "with a picture");
  await app.press("label:Post");
  await app.waitUntil(() => called("com.atproto.repo.createRecord").length === 1);
  const upload = called("com.atproto.repo.uploadBlob");
  expect(upload).toHaveLength(1);
  expect(hdr(upload[0] as never, "content-type")).toBe("image/png");
  // The bytes as they are, not JSON (the stub reads the body as text: the PNG signature after its first byte).
  expect(String(upload[0].body).slice(1, 4)).toBe("PNG");
  expect(called("com.atproto.repo.createRecord")[0].body.record).toMatchObject({
    text: "with a picture",
    embed: { $type: "app.bsky.embed.images", images: [{ image: BLOB, alt: "", aspectRatio: { width: 40, height: 30 } }] },
  });
});

test("composer: an image alone can be posted; a removed image isn't uploaded", async () => {
  const { app, called } = await signedIn(posting);
  await app.waitFor("text:Quote me");
  await app.press("label:New post");
  await app.waitFor("id:composer-input");
  expect(app.enabled("label:Post")).toBe(false);
  await app.paste("id:composer-input", { files: ["testdata/pasted.png", "testdata/pasted.png"] });
  await app.waitUntil(() => app.count("label:Remove image") === 2);
  await app.press("label:Remove image >> nth=0");
  expect(app.enabled("label:Post")).toBe(true);
  await app.press("label:Post");
  await app.waitUntil(() => called("com.atproto.repo.createRecord").length === 1);
  expect(called("com.atproto.repo.uploadBlob")).toHaveLength(1);
  expect(called("com.atproto.repo.createRecord")[0].body.record.text).toBe("");
});

test("composer: only images are attached, and at most 4", async () => {
  const { app } = await signedIn(posting);
  await app.waitFor("text:Quote me");
  await app.press("label:New post");
  await app.waitFor("id:composer-input");
  await app.paste("id:composer-input", { uris: ["file:///home/user/notes.txt"] });
  await app.waitFor("id:composer-error");
  expect(app.texts().join(" ")).toContain("notes.txt: only images can be attached");
  const five = Array(5).fill("testdata/pasted.png");
  await app.paste("id:composer-input", { files: five });
  await app.waitUntil(() => app.texts().join(" ").includes("Up to 4 images per post"));
  expect(app.count("label:Remove image")).toBe(4);
});

test("quote: posts the quoted post as a record embed, or with pasted images as recordWithMedia", async () => {
  const { app, called } = await signedIn(posting);
  await app.waitFor("text:Quote me");
  const quoted = { uri: postBy(bob, 1).post.uri, cid: postBy(bob, 1).post.cid };
  await app.press("label:Quote >> nth=0");
  await app.waitFor("id:composer-input");
  await app.type("id:composer-input", "just a quote");
  await app.press("label:Post");
  await app.waitUntil(() => called("com.atproto.repo.createRecord").length === 1);
  expect(called("com.atproto.repo.createRecord")[0].body.record.embed).toEqual({ $type: "app.bsky.embed.record", record: quoted });

  await app.press("label:Quote >> nth=0");
  await app.waitFor("id:composer-input");
  await app.paste("id:composer-input", { files: ["testdata/pasted.png"] });
  await app.waitFor("id:composer-images");
  await app.type("id:composer-input", "quote and picture");
  await app.press("label:Post");
  await app.waitUntil(() => called("com.atproto.repo.createRecord").length === 2);
  expect(called("com.atproto.repo.createRecord")[1].body.record.embed).toMatchObject({
    $type: "app.bsky.embed.recordWithMedia",
    record: { $type: "app.bsky.embed.record", record: quoted },
    media: { $type: "app.bsky.embed.images", images: [{ image: BLOB }] },
  });
});
