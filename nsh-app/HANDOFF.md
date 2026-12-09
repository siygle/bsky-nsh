# Handoff: Bluesky on NSH — OAuth in progress

Branch: `oauth` (from `nsh-rewrite`). Repo: https://github.com/siygle/bsky-nsh

## State of the project

`nsh-app/` is a standalone Native Shell (NSH 0.9) TSX app: the Bluesky client rewritten from the React Native
app in the repo root (which is untouched). See `README.md` for features and layout.

- Works: Home (Following/Discover), threads, profiles, search, grouped notifications, composer, like/repost,
  per-platform looks (`src/look.ts`): Omarchy on Linux (`src/omarchy.ts`), Material 3 on Android.
- Sign-in today: **app password** (`src/api.ts` `login()`, `src/screens/Login.tsx`), session in nsh `Storage`.
- Checks: `nsh check` passes; `nsh test App.test.tsx` 7/7 pass; `nsh test Live.test.tsx` hits the real AppView.

## The task: replace app-password sign-in with AT Protocol OAuth

Spec: https://atproto.com/specs/oauth. Public native client: PAR + PKCE S256 + DPoP ES256 with server nonces,
`transition:generic` scope.

### Done (`src/oauth.ts`, type-checks, never run against a real server)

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

### To do

1. **Host the client metadata** at exactly `CLIENT_ID` (HTTP 200, `application/json`, no redirect). Draft:
   `oauth/oauth-client-metadata.json`. GitHub Pages is **not enabled** on the repo yet (siygle.github.io/bsky-nsh
   404s) — needs the owner's go-ahead. If another host is used, change `CLIENT_ID`, `CALLBACK_SCHEME` and the JSON
   together. For local dev, the spec's `http://localhost?redirect_uri=…&scope=…` client_id is an alternative
   (loopback redirect, would need a local listener — NSH has no HTTP server API; custom scheme is simpler).
2. **Claim the scheme**: add `"io.github.siygle"` to `nsh.json` `schemes` (keep `bluesky-nsh`).
3. **Wire `src/api.ts`**: session type becomes `OAuthSession`; `xrpc()` signed-in path calls `oauth.pdsRequest`
   against `session.pds`; on `needsRefresh` run `refreshSession` (serialize — refresh tokens are single use; keep
   the existing `refreshing` promise pattern), save, retry once; on `endsSession` sign out. Persist nonces after
   requests. `logout()` → `revoke`. `requireDid()` keeps working off `session.did`. Drop `login()`/`createSession`.
   Old stored app-password sessions (have `accessJwt`) must be discarded on restore.
4. **Callback**: on start, `UrlScheme.on("open")` (from `nsh`); if `oauth.isCallback(url)`, look up the pending
   sign-in by `callbackState(url)` (store `PendingSignIn` in `Storage`, expire after ~10 min), `finishSignIn`,
   save session, `pollUnread()`. Ignore unknown states (links are untrusted input).
5. **Login screen** (`src/screens/Login.tsx`): one field "Handle or server" (blank = bsky.social), button
   "Sign in with Bluesky" → `beginSignIn` → `openUrl(pending.authorizeUrl)` → "Waiting for your browser…" with
   Cancel. Keep the per-look field styles already there. No password field.
6. **Tests** (`App.test.tsx`): stub the network (`open(..., { network: {...} })` with function routes to assert
   PAR params, DPoP header, nonce retry), `app.openedUrls()` to see the authorize URL, `app.openWithUrl(callback)`
   to deliver the redirect; cover state mismatch, `iss` mismatch, `sub` mismatch, refresh on 401. Pure tests for
   `dpopProof` (verify the signature with the public JWK) and `b64url`.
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
