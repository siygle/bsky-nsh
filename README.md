# Bluesky on Native Shell (NSH)

A Bluesky client on [Native Shell](https://nsh.dev): one TSX codebase rendered with **native views on every platform**:
UIKit on iOS, Android views, AppKit on macOS, GTK 4 on Linux, Win32 on Windows, and HTML on the web.
Originally derived from [bluesky-social/social-app](https://github.com/bluesky-social/social-app) (MIT); now maintained
independently.

## Run

```sh
nsh run                    # this desktop (GTK on Linux, AppKit on macOS, Win32 on Windows)
nsh run --target web       # browser
nsh run --target android   # emulator / device over adb
nsh run --target ios       # simulator (macOS + Xcode)
nsh test .                 # headless tests (network stubbed)
nsh test Live.test.tsx     # smoke test against the real public AppView
nsh check                  # TypeScript
nsh package --target android   # installable app (also ios, macos, linux, windows, web)
```

Sign in with Bluesky (AT Protocol OAuth): enter your handle or server, sign in on your server's page in the browser,
and it sends you back to the app (`io.github.siygle:/callback`). Needs the client metadata hosted (see `HANDOFF.md`).
Signed out, the app reads the public AppView (`public.api.bsky.app`): Discover, threads, profiles and search all work.

## Deck layout (desktops)

On macOS, Linux and Windows the app has a second layout: **the deck**, columns side by side as in TweetDeck. Switch with
**Deck** in the sidebar or Settings → Layout; the rail's bottom button goes back to the classic layout. The choice is
kept (`bsky.layout`), and a main window under 900 pt shows the classic layout until it is wide again.

- Columns (`src/deck.ts`, kept as `bsky.deck.columns`, up to 8): Following, Notifications, your profile, Discover,
  Search, and any pinned feed or list. Each column header refreshes, changes width (S 320 / M 380 / L 480 pt), moves
  left or right and removes the column. The rail scrolls to a column.
- Columns render the app's own screens and feeds (same filters, muted words, keyboard and optimistic actions).
- Posts, profiles and other pages open in one **detail window** (`src/Detail.tsx`) with Back / Esc; hosts without
  windows dock it at the right of the main window.

## Platform looks

The app follows each platform's own conventions (`src/look.ts`), decided at run time:

**Linux on Omarchy** (`src/omarchy.ts`): detected from Hyprland plus `~/.local/state/omarchy/current/theme/colors.toml`.
- Colors come from the current Omarchy theme (accent, background, foreground, red/green/magenta for actions), with
  control fills mixed as the Omarchy shell does (foreground at 8% hover, 18% selected). Light and dark themes both work.
- Corners follow Hyprland's `decoration:rounding` (sharp on Omarchy's default), font follows `omarchy font set`.
- Live: `omarchy theme set` / `omarchy font set` (inotifywait) and Hyprland `configreloaded` (socat) restyle the
  running app; no polling.
- Keyboard first: `j`/`k` cursor, `Enter` open, `l` like, `r` reply, `t` repost, `q` quote, `n` new post, `/` search,
  `1`-`4` tabs, `[`/`]` feeds, `.` refresh, `Esc` back, `?` help. Key hints shown in the rail and buttons.
- Navigation stays on screen at every width (icon rail when tiled narrow); notifications appear top-right framed in
  the accent; dialogs are accent-bordered cards.

**Android** (Material 3): system navigation bar, 16dp-corner FAB that rises above snackbars, bottom snackbars,
ripples, full-screen composer with a close icon, outlined text fields, pill search bar, primary tabs with a full-width
indicator, start-aligned top app bar, haptic tick on like.

**Elsewhere**: the original Bluesky look.

Screenshots: `nsh test Look.test.tsx --target gpui` (or `--target linux`) and `--target android` write to `/tmp/shots`.

Linux needs `webkitgtk-6.0` for `nsh run` (GTK). Without it, `nsh run --target gpui` works.

## What's ported

| Area | Original (RN) | NSH rewrite |
|---|---|---|
| Navigation | React Navigation, per-tab stacks | `NavStack` per tab (UINavigationController on iOS, predictive back on Android) |
| Tab bar | custom JS bar | `nsh/mobile` `TabBar` (system UITabBar / Material 3), sidebar on wide desktop windows |
| Feeds | FlatList + react-query | native recycling `List` with pull-to-refresh and infinite scroll |
| Home | Following + Discover | ✓ |
| Thread | ancestors, highlighted post, nested replies | ✓ |
| Profile | header, follow, Posts / Replies / Media / Likes | ✓ |
| Notifications | grouped likes/reposts/follows, replies/mentions/quotes as posts, unread badge | ✓ |
| Search | posts and people, hashtags open a search | ✓ |
| Composer | replies, quotes, 300-grapheme limit, mention/link/tag facets, images | ✓ (native `Dialog`, page sheet on iOS); images by paste (Ctrl/⌘+V: image data, or image files copied in a file manager), up to 4, over 1 MB drawn smaller; quote + images posts as `recordWithMedia` |
| Interactions | like, repost (optimistic) | ✓ |
| Post menu | copy link/text, translate, delete | ✓ (action sheet) |
| Bookmarks | save posts, Saved screen | ✓ |
| Lists of people | followers, following, liked by, reposted by, quotes | ✓ |
| Moderation | mute / block, muted & blocked lists | ✓ (no content labels yet) |
| Pinned posts | on profiles | ✓ |
| Appearance | light / dark / system | ✓ (outside Omarchy, which follows its theme) |
| Feeds & lists | feed page (like, save, pin), My feeds + suggested, list page, profile Lists tab | ✓ (no starter packs, list editing or feed search) |
| Home feeds | pinned feeds and lists from the account's saved feeds | ✓ (`[` / `]` switch; no feed picker yet) |
| Edit profile | name, bio | ✓ (no avatar/banner upload yet) |
| Preferences | Following feed, thread reply sort, content / post languages | ✓ (account preferences; languages on the device) |
| Muted words | words & tags, hidden from Home feeds | ✓ (no expiry UI; not in threads/search yet) |
| Rich text | facets (UTF-8 byte ranges) | ✓ (`src/api.ts` `segments`) |
| Embeds | images, link cards, quotes, record+media, video | ✓ (video shows its poster) |
| Auth | @atproto/api session + refresh | OAuth (PAR, PKCE, DPoP; `src/oauth.ts`), session in `nsh` `Storage`, token refresh |
| Theme | ALF tokens, light/dark | `theme.json` (shadcn cssVars) with Bluesky colors, follows system dark mode |
| Icons | SVG components | the same SVGs from `assets/icons/ui`, tinted natively |

Not ported yet: DMs (chat.bsky), starter packs, list editing, feed search, content labels, picking images
with a file picker, alt text, video upload, video playback, push notifications, i18n (lingui), onboarding/signup.

## Layout

```
App.tsx              shell: tabs, nav stacks, sidebar, FAB, toast, composer; the deck when chosen
src/Routes.tsx       route → page, shared by the tabs and the deck's detail window
src/Deck.tsx         deck layout: rail, columns; src/deck.ts its column model; src/Detail.tsx the detail window
src/api.ts           XRPC client (auth, refresh, reads, writes, facets, rich text segments)
src/types.ts         lexicon types used
src/state.ts         tabs, nav stacks, optimistic interactions, composer, unread count
src/Feed.tsx         pager + native List
src/Post.tsx         post rendering, embeds, actions
src/Composer.tsx
src/screens/         Home, Thread, Profile, Search, Notifications, Login, Settings
theme.json           design tokens (light/dark)
```
