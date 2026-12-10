// Screenshots of the real window (home, and the deck with its detail window), for checking the look by eye:
//   nsh test Look.test.tsx --target gpui      (Linux desktop; Omarchy look on an Omarchy desktop)
//   nsh test Look.test.tsx --target android   (Material look on a device or emulator)
import { open, test } from "nsh/test";

let n = 0;
const out = (name: string) => `/tmp/shots/${++n}-${name}.png`;

test("look: home feed", async () => {
  const app = await open("./App.tsx", { network: "live" } as never);
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("@")), { timeout: 30000 });
  await app.wait(2500);
  await app.screenshot(out("home"));
  // A desktop's rail is a view; Android's tab bar is the system's, pressed by its title.
  await app.press("label:Explore").catch(() => app.press("text:Explore"));
  await app.wait(800);
  await app.screenshot(out("explore"));
  await app.press("label:Profile").catch(() => app.press("text:Profile"));
  await app.wait(800);
  await app.screenshot(out("profile-login"));
});

test("look: deck", async () => {
  const columns = [
    { id: "following", kind: "timeline", title: "Following", width: "M" },
    { id: "notifications", kind: "notifications", title: "Notifications", width: "M" },
    { id: "discover", kind: "feed", title: "Discover", uri: "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot", width: "M" },
  ];
  const app = await open("./App.tsx", { network: "live", storage: { "bsky.layout": "deck", "bsky.deck.columns": JSON.stringify(columns) } } as never);
  await app.waitFor("id:deck", { timeout: 30000 });
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("@")), { timeout: 30000 });
  await app.wait(2500);
  await app.screenshot(out("deck"));
  await app.press("id:menu-discover");
  await app.wait(500);
  await app.screenshot(out("deck-column-menu"));
  await app.keyboard.press("escape");
  // A post's author opens their profile in the detail window.
  const handle = app.texts().find((t) => t.startsWith("@"))!;
  await app.press(`text:${handle} >> nth=0`);
  await app.waitFor("id:detail", { timeout: 15000 });
  await app.wait(3000);
  await app.window("detail").screenshot(out("deck-detail"));
});
