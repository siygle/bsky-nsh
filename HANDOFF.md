# Handoff: Bluesky on NSH — OAuth in progress

Branch: `oauth` (from `nsh-rewrite`). Repo: https://github.com/siygle/bsky-nsh

## State of the project

The repo root is a standalone Native Shell (NSH 0.9) TSX app: the Bluesky client rewritten from the React Native
social-app. See `README.md` for features and layout.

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

1. ~~Host the client metadata~~ **Done (2026-12-10):** GitHub Pages on `siygle/bsky-nsh` serves branch `gh-pages`
   (orphan, only `oauth-client-metadata.json` + `.nojekyll`, commit `8264e3d9a`).
   `https://siygle.github.io/bsky-nsh/oauth-client-metadata.json` → 200, `content-type: application/json; charset=utf-8`,
   `access-control-allow-origin: *`, body identical to `oauth/oauth-client-metadata.json`.
7. Try a real sign-in (needs a Bluesky account and its password/2FA typed by the owner in the browser).

### OAuth clients: production (default) and localhost development client

The one switch is `OAUTH_CLIENT` in `src/oauth.ts` (`DEFAULT_OAUTH_CLIENT = "production"`), changed at runtime by
Settings → **Sign-in client** (shown signed out only), stored as `bsky.oauthClient`.

| | Production (default) | Localhost development client (opt-in) |
|---|---|---|
| `client_id` | `https://siygle.github.io/bsky-nsh/oauth-client-metadata.json` | `http://localhost?redirect_uri=http%3A%2F%2F127.0.0.1%2Fcallback&scope=atproto%20transition%3Ageneric` |
| redirect | `io.github.siygle:/callback` (custom scheme, OS opens the app) | `http://127.0.0.1/callback` (loopback; the port is ignored by the server) |
| callback reaches the app | yes, `UrlScheme.on("open")` | **no**: NSH has no HTTP server, so the browser shows "can't connect"; the user copies the address and pastes it on the sign-in screen (Paste / Complete sign-in) |
| client auth | none (public client) | none (`token_endpoint_auth_method` none, public client) |

- The client a sign-in uses is stored in the pending sign-in and in the session (`clientId`, `redirectUri`), so the
  code exchange, refresh and revoke use the same `client_id`; sessions from before have none and use production.
- Pasted links are checked: loopback `http://127.0.0.1` / `[::1]`, path `/callback`, and the `state` of the sign-in the
  app is waiting for. A link from another attempt doesn't consume the pending sign-in.
- Spec (https://atproto.com/specs/oauth, "Localhost Client Development"): client_id `http://localhost` with no port and
  empty path; `redirect_uri` must be a loopback IP (`127.0.0.1` or `[::1]`), path matched, port ignored; authorization
  servers are *encouraged* to support it, it's optional. Localhost clients are public clients, so the spec's
  "untrusted public client" lifetimes apply: overall session and refresh-token lifetime should be limited to 2 weeks
  (servers decide).

**Real login test**
- Production: install/run the app (`nsh run --target gpui`), Profile → Sign in → enter handle → browser opens the
  server's page → sign in and approve → the browser redirects to `io.github.siygle:/callback?…`; the OS must hand
  that scheme to the app (registered in `nsh.json` `schemes`; on Linux this needs the desktop entry of an installed
  package, `nsh run` may not register it). Expect toast "Signed in as @…".
- Localhost: Settings → Sign-in client → Localhost development client → sign in → in the browser, after approving, the
  address bar shows `http://127.0.0.1/callback?code=…&state=…&iss=…` on an error page → copy it → app: Paste →
  Complete sign-in.
- Both: restart the app and check the session is restored; like/post to check token refresh (access tokens ≤ 30 min).

## Gotchas

- Linux GTK host needs `webkitgtk-6.0` (not installed here): use `nsh run --target gpui`.
- `nsh.json` has `capabilities`, so anything new the app reaches must be granted there (network is `*`;
  `openUrl` allows https/http/mailto — fine for the authorize URL).
- Android emulator AVD `bible_phone` exists; `nsh test Look.test.tsx --target android` screenshots to /tmp/shots.
  The system TabBar can't be pressed by the test driver (use `adb shell input tap`).
- `numberOfLines` is a style (`line-clamp-N`), not a Text prop. Custom tokens (`like`, `repost`) are typed
  `string | number` by `token()`: wrap in `String()`.

## Feature migration (after OAuth)

Inventory: the RN app (`src/routes.ts`, `src/screens`, `src/view/screens`, `src/components/PostControls`) against
`nsh-app`. "Stable" = shipped in RN to everyone, not behind a gate/beta flag, not marked experimental.
One local commit per feature; each adds headless tests (stubbed network) to `App.test.tsx`.

| # | Feature (RN) | Stable in RN | nsh-app | Notes |
|---|---|---|---|---|
| 1 | Post menu: copy link, copy text, translate, delete own post | yes | migrated | `d4078e7`. `AlertDialog` action sheet, `Clipboard`, `openUrl` |
| 2 | Pinned post on profiles | yes | migrated | `45aa0b7`. `getAuthorFeed includePins` on Posts, `reasonPin` row keyed apart |
| 3 | Followers / Following lists (`ProfileFollowers`, `ProfileFollows`) | yes | migrated | `8389943`. `src/screens/People.tsx`, counts on the profile header |
| 4 | Liked by / Reposted by / Quotes (`PostLikedBy`, `PostRepostedBy`, `PostQuotes`) | yes | migrated | `bd07563`. counts on the highlighted post |
| 5 | Mute / block accounts, Moderation → muted / blocked lists | yes | migrated | `a3332e1`. profile "…" menu (also copy link); Settings rows |
| 6 | Bookmarks (save post, Saved screen) | yes | migrated | `d17fba1`. bookmark action on posts, Settings → Saved posts |
| 7 | Appearance: light / dark / system | yes | migrated | `877f8cb`. `setColorScheme`, key `bsky.appearance`; hidden on Omarchy (its theme decides) |
| 8 | Saved / pinned custom feeds on Home, feed screen | yes | migrated (Home tabs) | `873c2bf`, lists `a04f658`. pinned `savedFeedsPrefV2` items as Home tabs in order (`getFeedGenerators`, `getList` + `getListFeed`), `[` / `]` cycle; no standalone feed screen or feed picker yet (#13) |
| 9 | Edit profile (name, bio) | yes | migrated | `9a4a804`. `getRecord` + `putRecord` with `swapRecord`, keeps avatar/banner/other fields; 64 / 256 graphemes; avatar/banner need #10 |
| 10 | Images in the composer | yes | partly | by paste only (`onPaste`: image data, or `file:` URIs read with `fs`, which `nsh.json` grants for ~/Pictures, Downloads, Desktop, Documents). `api.uploadBlob` sends a raw body (`CallOpts.raw`, both `pdsRequest`s take bytes); images embed with `aspectRatio`, quote + images = `recordWithMedia`. Over 1 MB: `src/media.ts` draws it smaller on an `OffscreenCanvas` (GPUI encodes PNG only, JPEG asks give PNG; canvases draw nothing from `blob:` URLs, so it draws from a `data:` URL). Pending: file picker / drop, alt text, video (`app.bsky.video` service) |
| 11 | Video playback | yes | pending | NSH has `Video`; HLS playlists need checking on each host (GUI test) |
| 12 | Muted words, content labels / moderation prefs | yes | partly | muted words & tags `fd340f9` (Settings page, hidden from Home feeds, `matchMuteWords` rules, expired words kept stored). Pending: content labels / labelers / adult-content prefs, muted words in threads/search/notifications, expiry & duration UI |
| 13 | Lists, starter packs, feed discovery (`Feeds`, `ProfileList`, `StarterPack`) | yes | partly | pinned lists on Home `a04f658`; list page + profile Lists tab `71c35d0a4`; feed page (like / save / pin), Settings → Feeds (saved feeds and lists, suggested feeds) in the next commit. Pending: starter packs, creating / editing lists, adding people to lists, feed search, reordering saved feeds, list mute/block, own lists on Home picker, lists on profile of others' list membership |
| 14 | Thread / following-feed preferences, content languages | yes | migrated | `7279e48` (`feedViewPref`, `src/prefs.ts`), `91278ab` (`threadViewPref` sort), `8d209dc` (languages: `Accept-Language` on custom feeds, post `langs`, key `bsky.languages`). The language filter judges only posts that declare one language: RN also guesses undeclared ones with `lande`, a new dependency |
| 15 | Notification filters (tabs) | partly | pending | the fork's newest tabs (`GroupedNotificationsFeed`) are recent; check before porting |
| 16 | i18n (lingui) | yes | pending | NSH has `nsh/i18n`; large mechanical work |
| 17 | DMs (`chat.bsky`) | yes | blocked | needs OAuth scope `transition:chat.bsky` in the client metadata + `atproto-proxy` → owner decision |
| 18 | Push notifications | yes | blocked | needs a push service / background delivery: new architecture |
| 19 | Sign-up / onboarding | yes | blocked | OAuth sign-up (`prompt=create`) or a web hand-off: owner decision |
| — | App passwords settings, Find contacts, age assurance, app icon, Atmosphere, debug screens | — | not planned | not needed with OAuth, platform-specific, gated or internal |

Notes from migrating 1–7:
- Settings is only reachable from the user's own profile, so Appearance needs a sign-in (fixed in `6b18bb4`).
- The post action row now has six actions (reply, repost, like, save, quote, more): check it at phone widths.
- The profile feed loads its first page twice on open (pre-existing; seen in the pinned-post test).
- `nsh test App.test.tsx`: 27 tests (18 before the migration).

Notes from migrating 8, 9, 14, 12 (part), 13 (part):
- Signed-out entry to Settings: a "Settings" button on the sign-in screen (`6b18bb4`).
- Preferences (`src/prefs.ts`): cached per account; every write re-reads the server list, replaces one `$type`
  and puts the whole array back (as `@atproto/api` does). Feeds reload after a change (`postedAt`).
- Profile double-load: not fixed. `ProfileFeed` mounts twice on open (each mount loads page 1); guarding the pager
  doesn't help, the fix is in how the profile tabs mount: not trivial.
- `nsh test App.test.tsx`: 40 tests.

Next: #12 content labels (labeler prefs + label rendering: large), #13 list / feed screens, then media (#10, #11).

Order: small, high-value, no new pieces first (1–7), then preferences-backed features (8, 9, 14, 12), then media
(10, 11), then large surfaces (13, 16). 17–19 wait for the owner.

## GUI test fixes (OmaBot on the Omarchy VM, 7bc5c68 / 94635ea)

- Languages showed only codes (en, zh…) on GPUI: no `Intl.DisplayNames` there. `d73a347`: static English name table
  in `src/languages.ts`, used when `Intl.DisplayNames` is missing or echoes the code.
- `ToggleRow`, default look: the off thumb was `bg-background` (1.2:1 on the muted track, dark and light). `707fb95`:
  `bg-muted-foreground` (5.3:1 dark, 3.9:1 light), `primary-foreground` when on.
- The New post FAB covered the bottom-right toggles on Settings pages: `707fb95` hides the FAB on Settings and its
  pages (languages, feedPrefs, threadPrefs, mutedWords), since Languages' bottom spacer only helps at the end of the scroll.
- `nsh test App.test.tsx`: 42 tests.

Findings to report upstream to NSH (not app-side, no app change):
- (a) Action sheets (`AlertDialog` `presentation: "actionSheet"`) show in a separate blank window (class
  `xyz.blueskyweb.nsh`) that Hyprland tiles beside the app, present from launch. The app opens no windows; the API
  has no in-window/overlay option. GPUI host.
- (b) Icons missing on first paint until a mouse move: icons are bundled SVG `<Image>`s tinted with the reactive
  `token("foreground")`; nothing in the app defers them. Probably the host's repaint. Unconfirmed.
- (c) A narrow window first lays out the wide sidebar: layout follows the reactive `windowSize()` (wide ≥ 800;
  nsh.json `defaultSize` 1100×800). Likely the host reports the default size before the real one.
- (d) Omarchy live theme/rounding updates failed: app-side, fixed. On GPUI `process.dataDir` is not null
  (`~/.local/share/<appid>`), but the app passed it as `cwd` to the read-only children (hyprctl, fc-match, the
  inotifywait and socat watchers) before that directory exists, so they failed with "cwd must be an existing
  directory". Now no `cwd` is passed to any of them (OmaBot round 3: `run`/`spawn` without `cwd` work), and the
  early return when `process.dataDir` is null is gone. No headless test: the test host isn't an Omarchy desktop, so
  `followOmarchy` stops at `detect()`. GUI check: the log no longer shows the cwd error.
- (e) `.SystemUIFont` warning: the string `failed to load font … : .SystemUIFont` is in `nsh-gpui-host`
  (`gpui::text_system`); not in the app or theme.json. GPUI host.
- (f) Omarchy rounding (OmaBot rounds 4–5, Hyprland 0.57.2, Lua config): app-side.
  - The option-spelling guess in `8f9af6612` was wrong: on 0.57 both `decoration:rounding` and `decoration.rounding`
    return 20, exit 0. That commit's other change was dropping the `-i 0` retry and returning 0 only when neither
    read gives a value; `e34fc8125` had already stopped passing `cwd` to hyprctl. Either of those, or hyprctl just
    answering in time (it has taken 3–5 s), could explain round 5's startup pass; the logs don't say which.
  - Why 20→0 live passes but 0→20 fails: `rounding()` returned 0 on any failed read (timeout 2000 ms, non-zero exit,
    unparsable output). A failure therefore looks like "square": correct when the target is 0, wrong when it is 20.
    No caching in the app: `applyOmarchy` builds a new theme each time and `setTheme` replaces it whole.
  - Fix (this commit): a failed read keeps the last good rounding (`keptRounding`); hyprctl timeout 2000 → 5000 ms;
    on `configreloaded` the theme is read again after 150 ms and once more after 1 s (reload may still be settling);
    `console.debug` lines for the value read and for failures.
  - Verified by OmaBot round 6 at `0af521bc6`: startup with rounding 20, live 20→0 and 0→20 all pass. App
    `console.debug` is not shown on nsh 0.9.0 (not even with `-v`), so the failure lines (no value in the output,
    hyprctl failed or timed out) are `console.warn` and show; only the success line `omarchy: rounding N` stays `debug`.

Notes from migrating 13 (partial, lists and feeds):
- `src/screens/Lists.tsx` (list page: curated lists show members' posts, moderation lists their members) and
  `src/screens/Feeds.tsx` (feed page, Settings → Feeds). Saved-feed edits go through `editPreference` (fresh read,
  replace one `$type`): `setSavedFeed` saves / pins / unpins / removes and bumps `savedFeedsChanged`, so Home's tabs
  reload. Feed items get a random 13-char id like the official app's TID.
- Profile tabs now share one pager of posts and lists (`ProfileItem`); the Lists tab shows for every profile.
- `nsh test App.test.tsx`: 48 tests.

App Password sign-in (alongside OAuth):
- The sign-in page has a segmented switch `OAuth | App Password` (OAuth by default; `mode` in `Login.tsx`). OAuth mode is
  unchanged, including the production / localhost client switch in Settings. App Password mode: handle or email + App
  Password (masked), a hint to use an App Password rather than the main password with a link to
  bsky.app/settings/app-passwords, and an "Email code" field that appears when the server answers
  `AuthFactorTokenRequired` (second Sign in sends `authFactorToken`).
- `src/password.ts`: `createSession` (PDS from handle → DID → PDS; for an email, or when resolution fails, the
  bsky.social entryway; the account's PDS then comes from the response's `didDoc`, or the DID), `refreshSession`
  (refresh token as Bearer; a 400/401 ends the session as `invalid_grant`), `deleteSession`, and `pdsRequest` (Bearer;
  400/401 `ExpiredToken`/`InvalidToken` → `needsRefresh`).
- Storage: the same `bsky.session` key. A password session is `{ kind: "password", did, handle, pds, service,
  accessToken, refreshToken }`; OAuth sessions have no `kind` (old ones stay valid = OAuth). `api.ts` picks Bearer or
  DPoP in `pdsCall`, `refreshSession` in `refresh`, and `deleteSession` or `revoke` in `logout`. Old pre-OAuth sessions
  (with `accessJwt`) are still discarded.
- Settings was a plain `View`: with Saved posts, Feeds, … its last rows (Sign out, About) fell below an 800 pt window and
  could not be reached. It is a `Scroll` now.
- `nsh test App.test.tsx`: 58 tests (6 new for App Password: sign-in + Bearer, 2FA code, wrong password, email at the
  entryway, refresh + retry, refused refresh, sign out → deleteSession).

## Deck layout (merged from the deck spike)

The repo was one app plus `deck-spike/`, a multi-column prototype on fake data. They are one app now (repo root):
the deck is a second layout of the real app on desktops, on real data. `deck-spike/` is deleted; its code stays in git
history (`0989868`) for what isn't ported yet.

- `src/state.ts`: `layoutPref` (`bsky.layout`), `mainWidth` (the main window's content width), `canDeck()` (desktop,
  ≥ 900 pt), `deckMode()`. In deck mode `push()` opens the route in the detail window (`detailStack`) instead of the
  hidden tab stack, so every existing link (posts, profiles, people, Settings pages) works unchanged.
- `src/Routes.tsx`: the route → page switch, moved out of `App.tsx`, used by the tabs and the detail window.
- `src/deck.ts` / `src/Deck.tsx`: columns (`timeline`, `feed`, `list`, `notifications`, `search`, `profile`), persisted;
  timeline/feed/list columns use Home's `feedPager` (same filters and muted words). Columns that need an account show
  the sign-in screen when signed out. Refresh and sign-in/out remount a column's content.
- `src/Detail.tsx`: `<Window id="detail">` controlled by `detailOpen`; falls back to a docked panel where windows aren't
  available.
- Tests: 4 deck tests in `App.test.tsx` (62 total); `Look.test.tsx --target gpui` also screenshots the deck, a column
  menu and the detail window.

Not ported from the spike: the composer as its own window, attaching by picker or drop (paste is done, #10), video,
"always open a new detail window", the debug strip, j/k across deck columns.

