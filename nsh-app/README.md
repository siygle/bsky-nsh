# Bluesky on Native Shell (NSH)

A rewrite of the [Bluesky social-app](https://github.com/bluesky-social/social-app) (React Native + Expo)
on [Native Shell](https://nsh.dev): one TSX codebase rendered with **native views on every platform**:
UIKit on iOS, Android views, AppKit on macOS, GTK 4 on Linux, Win32 on Windows, and HTML on the web.
The React Native app in the parent directory is left untouched; this directory is a standalone NSH app.

## Run

```sh
cd nsh-app
nsh run                    # this desktop (GTK on Linux, AppKit on macOS, Win32 on Windows)
nsh run --target web       # browser
nsh run --target android   # emulator / device over adb
nsh run --target ios       # simulator (macOS + Xcode)
nsh test .                 # headless tests (network stubbed)
nsh test Live.test.tsx     # smoke test against the real public AppView
nsh check                  # TypeScript
nsh package --target android   # installable app (also ios, macos, linux, windows, web)
```

Sign in with your handle and an **app password** (bsky.app → Settings → Privacy and security → App passwords).
Signed out, the app reads the public AppView (`public.api.bsky.app`): Discover, threads, profiles and search all work.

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
| Composer | replies, quotes, 300-grapheme limit, mention/link/tag facets | ✓ (native `Dialog`, page sheet on iOS) |
| Interactions | like, repost (optimistic) | ✓ |
| Rich text | facets (UTF-8 byte ranges) | ✓ (`src/api.ts` `segments`) |
| Embeds | images, link cards, quotes, record+media, video | ✓ (video shows its poster) |
| Auth | @atproto/api session + refresh | small XRPC client, session in `nsh` `Storage`, token refresh |
| Theme | ALF tokens, light/dark | `theme.json` (shadcn cssVars) with Bluesky colors, follows system dark mode |
| Icons | SVG components | the same SVGs from `assets/icons/ui`, tinted natively |

Not ported yet: DMs (chat.bsky), custom feed picker, lists/starter packs, moderation & labels, image/video upload in the
composer, video playback, push notifications, i18n (lingui), onboarding/signup, OAuth.

## Layout

```
App.tsx              shell: tabs, nav stacks, sidebar, FAB, toast, composer
src/api.ts           XRPC client (auth, refresh, reads, writes, facets, rich text segments)
src/types.ts         lexicon types used
src/state.ts         tabs, nav stacks, optimistic interactions, composer, unread count
src/Feed.tsx         pager + native List
src/Post.tsx         post rendering, embeds, actions
src/Composer.tsx
src/screens/         Home, Thread, Profile, Search, Notifications, Login, Settings
theme.json           design tokens (light/dark)
```

`package.json` here only marks the app root: without it `nsh test` resolves the parent React Native workspace and finds no tests.
