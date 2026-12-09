# Handoff: Bluesky on NSH — OAuth in progress

Branch: `oauth` (from `nsh-rewrite`). Repo: https://github.com/siygle/bsky-nsh

## State of the project

`nsh-app/` is a standalone Native Shell (NSH 0.9) TSX app: the Bluesky client rewritten from the React Native
app in the repo root (which is untouched). See `README.md` for features and layout.

- Works: Home (Following/Discover), threads, profiles, search, grouped notifications, composer, like/repost,
  per-platform looks (`src/look.ts`): Omarchy on Linux (`src/omarchy.ts`), Material 3 on Android.
- Sign-in: **AT Protocol OAuth**, wired in (steps 2–6 below), but **never run against a real server**: the client
  metadata isn't hosted yet (step 1). App passwords are gone; an old stored app-password session is discarded.
- Checks: `nsh check` passes; `nsh test App.test.tsx` 18/18 pass (headless, network stubbed);
  `nsh test Live.test.tsx` 2/2 (real AppView, signed out). `Look.test.tsx` needs `--target` (screenshots).

## The task: replace app-password sign-in with AT Protocol OAuth

Spec: https://atproto.com/specs/oauth. Public native client: PAR + PKCE S256 + DPoP ES256 with server nonces,
`transition:generic` scope.

### Done: the client (`src/oauth.ts`, type-checks, never run against a real server)

- DPoP: ES256 keys via WebCrypto (verified to work in NSH's runtime: sign, export/import JWK), proofs with
  `jti`/`htm`/`htu`/`iat`/`nonce`/`ath`; key kept as JWK so a session survives restarts.
- Identity: handle → DID (`/.well-known/atproto-did`, then AppView `resolveHandle`), DID doc (plc.directory,
  did:web), bidirectional handle check, PDS from the doc, auth server from `/.well-known/oauth-protected-resource`,
  auth-server metadata with issuer check.
- `beginSignIn(input)`: handle, DID, server URL or empty (bsky.social) → PAR → returns `PendingSignIn` with
  `authorizeUrl`.
- `finishSignIn(pending, url)`: checks redirect, `state`, `iss`, error; token exchange; checks `token_type`, `scope`
  has `atproto`, `sub` equals the entered DID; re-resolves `sub` and confirms its PDS names the same issuer.
- `refreshSession`, `revoke`, `endsSession`, and `pdsRequest` (DPoP-bound resource request, nonce retry,
  `needsRefresh` on expired token).

Constants: `CLIENT_ID = https://siygle.github.io/bsky-nsh/oauth-client-metadata.json`,
`REDIRECT_URI = io.github.siygle:/callback` (scheme = client_id host reversed, as the spec requires).

### Done: wiring it in (steps 2–6, tested headless only)

2. `nsh.json` `schemes`: `bluesky-nsh` and `io.github.siygle`.
3. `src/api.ts`: the session is an `OAuthSession`. Signed-in `xrpc()` goes through `oauth.pdsRequest` to
   `session.pds`; on `needsRefresh` one refresh (`refresh(staleToken)`: concurrent callers share the `refreshing`
   promise, a caller whose token was already replaced just retries), saved, request retried once. A refresh error that
   `endsSession` signs out; other refresh errors (offline) keep the session. The PDS nonce is persisted when it
   changes; AS nonces come back in refreshed sessions. `logout()` → `oauth.revoke` (fire and forget). `login()`,
   `createSession` and `T.Session` are gone; `restoreSession()` drops a stored session that has `accessJwt` or lacks
   the OAuth fields. Settings shows `session.pds` instead of `service`.
4. Callback: `App.tsx` listens to `UrlScheme.on("open")` → `api.handleCallback(url)`: ignores links that aren't
   `io.github.siygle:` or whose `state` has no pending sign-in; pending sign-ins live in `Storage` under
   `bsky.oauth.pending.<state>`, one use (removed before the exchange), 10 min (`PENDING_TTL_MS`; expired ones pruned at
   start). Success → saved session, toast "Signed in as @…", `pollUnread()`. Failure → `api.signInError`, shown on
   the sign-in screen. `handleCallback` waits for `restoreSession()` so the restore can't overwrite a fresh session.
5. `Login.tsx`: one "Handle or server" field (blank = bsky.social), "Sign in with Bluesky" → `api.startSignIn` →
   `openUrl(authorizeUrl)` → "Waiting for your browser…" with Cancel (`api.cancelSignIn` drops the pending entry).
   `openUrl` reporting `opened: false` cancels with an error. Same per-look field styles; no password field.
6. `App.test.tsx` (+11 tests): full sign-in against stubbed PLC/PDS/auth server (PAR params, PKCE verifier vs.
   challenge, DPoP header/jwk/htu/nonce retry at PAR and PDS, `ath`, authorize URL via `openedUrls()`, callback via
   `openWithUrl`), unknown state ignored, `iss` mismatch (and the link is one use), `sub` mismatch, cancel, refresh
   on 401 (one refresh for concurrent 401s, rotated refresh token saved), refused refresh signs out, old app-password
   session discarded; pure: `b64url`, `dpopProof` signature verified with the public JWK, `finishSignIn`
   state/iss/redirect checks.

Not covered by tests: `logout()` → revoke (Settings' sign-out goes through a system dialog), PDS nonce retry on POST.

### To do

1. **Host the client metadata** at exactly `CLIENT_ID` (HTTP 200, `application/json`, no redirect). Draft:
   `oauth/oauth-client-metadata.json`. GitHub Pages is **not enabled** on the repo yet (siygle.github.io/bsky-nsh
   404s) — needs the owner's go-ahead. If another host is used, change `CLIENT_ID`, `CALLBACK_SCHEME` and the JSON
   together. For local dev, the spec's `http://localhost?redirect_uri=…&scope=…` client_id is an alternative
   (loopback redirect, would need a local listener — NSH has no HTTP server API; custom scheme is simpler).
7. Try it for real once metadata is hosted: `nsh run --target gpui` (Linux), `nsh run --target android`.

## Gotchas

- Run every `nsh` command **inside `nsh-app/`** (or pass `nsh-app`). `nsh-app/package.json` must stay: without
  it `nsh test` resolves the parent RN workspace and finds 0 tests.
- Linux GTK host needs `webkitgtk-6.0` (not installed here): use `nsh run --target gpui`.
- `nsh.json` has `capabilities`, so anything new the app reaches must be granted there (network is `*`;
  `openUrl` allows https/http/mailto — fine for the authorize URL).
- Android emulator AVD `bible_phone` exists; `nsh test Look.test.tsx --target android` screenshots to /tmp/shots.
  The system TabBar can't be pressed by the test driver (use `adb shell input tap`).
- `numberOfLines` is a style (`line-clamp-N`), not a Text prop. Custom tokens (`like`, `repost`) are typed
  `string | number` by `token()`: wrap in `String()`.
