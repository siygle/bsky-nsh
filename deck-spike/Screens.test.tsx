// Run with `nsh test Screens.test.tsx --target web` (headless Chrome). Under the headless engine the shots draw nothing.
import { open, test } from "nsh/test";
const OUT = "/workspace/deck-spike-dist/screens";
const opts = { platform: "linux" as const, storage: { "spike.desktop": "1" } };
type App = Awaited<ReturnType<typeof open>>;
async function toDeck(app: App) {
  await app.waitFor("id:classic-deck");
  await app.press("id:classic-deck");
  await app.waitFor("id:deck");
}

test("classic desktop and narrow", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, ...opts });
  await app.waitFor("id:classic-sidebar");
  await app.wait(400);
  await app.screenshot(`${OUT}/01-classic-desktop.png`);
  await app.press("id:classic-tab-profile");
  await app.wait(400);
  await app.screenshot(`${OUT}/02-classic-profile.png`);
  const narrow = await open("./App.tsx", { width: 720, height: 820, ...opts });
  await narrow.waitFor("id:classic");
  await narrow.wait(400);
  await narrow.screenshot(`${OUT}/03-classic-narrow.png`);
});

test("deck", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, ...opts });
  await toDeck(app);
  await app.wait(400);
  await app.screenshot(`${OUT}/04-deck.png`);
  await app.scroll("id:deck", 760);
  await app.wait(300);
  await app.screenshot(`${OUT}/05-deck-scrolled.png`);
  await app.scroll("id:deck", -2000);
  await app.press("id:rail-settings");
  await app.wait(300);
  await app.screenshot(`${OUT}/06-deck-settings.png`);
});

test("composer", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, ...opts });
  await toDeck(app);
  await app.press("id:rail-compose");
  await app.waitFor("id:composer-input");
  await app.type("id:composer-input", "Trying the deck composer. Reply and quote open it with context, and posting puts the post at the top of Home. #deckspike");
  await app.press("id:composer-image");
  await app.wait(400);
  await app.screenshot(`${OUT}/07-composer.png`);
});

test("deck with the detail panel", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, ...opts });
  await toDeck(app);
  await app.press("id:row-home1:1");
  await app.waitFor("id:detail-back");
  await app.wait(400);
  await app.screenshot(`${OUT}/08-deck-with-detail.png`);
});

test("dark deck and omarchy", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, colorScheme: "dark", ...opts });
  await toDeck(app);
  await app.wait(400);
  await app.screenshot(`${OUT}/09-deck-dark.png`);
});
