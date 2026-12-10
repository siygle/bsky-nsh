// Hits the real public AppView. Run: nsh test Live.test.tsx
import { expect, open, test } from "nsh/test";

const ready = (app: Awaited<ReturnType<typeof open>>) =>
  app.waitUntil(() => app.texts().some((t) => t.startsWith("@")), { timeout: 20000 });

test("live: discover feed → thread", async () => {
  const app = await open("./App.tsx", { network: "live", platform: "linux" });
  await ready(app);
  await app.press("id:discover-feed >> label:Reply >> nth=0").catch(() => {});
  expect(app.texts()).toContain("Sign in to interact with posts");
  // Open the first post's thread by its author handle row.
  const handle = app.texts().find((t) => t.startsWith("@"))!;
  await app.press(`text:${handle} >> nth=0`);
  await app.waitUntil(() => app.texts().includes("Post") && app.texts().some((t) => /reposts|likes/.test(t)), { timeout: 20000 });
});

test("live: search people", async () => {
  const app = await open("./App.tsx", { network: "live", platform: "linux" });
  await app.press("label:Explore");
  await app.press("text:People");
  await app.type("id:search-input", "bsky.app");
  await app.submit("id:search-input");
  await app.waitUntil(() => app.texts().some((t) => t === "@bsky.app"), { timeout: 20000 }).catch(() => {
    console.log("search texts:", app.texts().slice(0, 20).join(" | "));
    throw new Error("no results");
  });
});
