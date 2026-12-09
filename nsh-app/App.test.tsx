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
