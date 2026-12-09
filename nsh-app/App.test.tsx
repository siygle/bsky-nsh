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
