import { expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;
const L = (app: App, sel: string) => {
  const l = app.layout(sel);
  if (!l) throw new Error(`${sel} is not on screen`);
  return l;
};
const wide = { width: 1280, height: 820, platform: "macos" as const };

/** Classic is the default: switch to the deck the way the user does, with the sidebar's Deck item. */
async function toDeck(app: App) {
  await app.waitFor("id:classic-deck");
  await app.press("id:classic-deck");
  await app.waitFor("id:deck");
}

test("desktop starts in the classic single-column shell, as the existing app", async () => {
  const app = await open("./App.tsx", wide);
  await app.waitFor("id:classic-sidebar");
  expect(await app.shows("id:deck")).toBe(false);
  expect(await app.shows("id:rail")).toBe(false);
  expect(L(app, "id:classic-sidebar").width).toBe(244);
});

test("the sidebar's Deck item switches to the deck, and the deck's settings switch back", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  expect(await app.shows("id:classic")).toBe(false);
  for (const id of ["home1", "notifications2", "feed3", "feed4", "list5"]) await app.waitFor(`id:col-${id}`);
  expect(L(app, "id:col-home1").width).toBe(380);
  await app.waitFor("id:rail-compose");
  await app.press("id:rail-settings");
  await app.press("label:Switch to classic layout");
  await app.waitFor("id:classic-sidebar");
});

test("move and width buttons change the deck", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  const x0 = L(app, "id:col-home1").x;
  await app.press("id:right-home1");
  expect(L(app, "id:col-home1").x).toBeGreaterThan(x0);
  await app.press("id:width-home1");
  expect(L(app, "id:col-home1").width).toBe(480);
  await app.press("id:width-home1");
  expect(L(app, "id:col-home1").width).toBe(320);
});

test("rail icon scrolls its column into view", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  expect(L(app, "id:col-list5").clipped).toBe(true);
  await app.press("id:rail-list5");
  await app.waitUntil(() => !L(app, "id:col-list5").clipped);
});

test("each column scrolls on its own", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  await app.waitFor("id:row-home1:0");
  const a = L(app, "id:row-feed3:0").y;
  const h = L(app, "id:row-home1:1").y;
  await app.scroll("id:list-home1", 400);
  expect(app.layout("id:row-home1:1")?.y ?? -9999).toBeLessThan(h);
  expect(L(app, "id:row-feed3:0").y).toBe(a);
});

test("under 900pt a desktop is forced to the classic shell, with no Deck item", async () => {
  const app = await open("./App.tsx", { ...wide, width: 850 });
  await app.waitFor("id:classic-sidebar");
  expect(await app.shows("id:deck")).toBe(false);
  expect(await app.shows("id:classic-deck")).toBe(false);
  await app.setViewport(1280, 820);
  await app.waitFor("id:classic-deck");
});

test("narrow classic: no sidebar, bottom tab strip instead (as the app)", async () => {
  const app = await open("./App.tsx", { ...wide, width: 700 });
  await app.waitFor("id:classic-bottom-home");
  expect(await app.shows("id:classic-sidebar")).toBe(false);
});

test("mobile platforms only ever show the classic shell, with no deck entry", async () => {
  for (const platform of ["ios", "android"] as const) {
    const app = await open("./App.tsx", { width: 1280, height: 820, platform });
    await app.waitFor("id:classic");
    expect(await app.shows("id:deck")).toBe(false);
    expect(await app.shows("id:classic-deck")).toBe(false);
    expect(await app.shows("id:rail-compose")).toBe(false);
  }
});

test("classic: opening a post pushes a page in the tab, not a pop-up window", async () => {
  const app = await open("./App.tsx", wide);
  await app.waitFor("id:classic-c-following:0");
  await app.press("id:classic-c-following:0");
  await app.waitFor("id:classic-back");
  expect(app.windowIds().filter((i: string) => i.startsWith("detail")).length).toBe(0);
  await app.press("id:classic-back");
  await app.waitUntil(() => !app.shows("id:classic-back"));
});

test("deck: opening a post uses one shared detail window and a second click reuses it", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  await app.waitFor("id:row-home1:0");
  await app.press("id:row-home1:0");
  await app.waitUntil(() => app.windowIds().includes("detail"));
  await app.press("id:row-feed3:0");
  expect(app.windowIds().filter((i: string) => i.startsWith("detail")).length).toBe(1);
});

test("deck: the rail's compose button opens the composer in its own window; posting adds to the top of Home", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  await app.press("id:rail-compose");
  await app.waitUntil(() => app.windowIds().includes("composer"));
  await app.type("id:composer-input", "Hello from the deck");
  await app.press("id:composer-post");
  await app.waitUntil(() => !app.windowIds().includes("composer"));
  await app.waitFor("text:Hello from the deck");
});

test("deck: the n key opens the composer", async () => {
  const app = await open("./App.tsx", wide);
  await toDeck(app);
  await app.keyboard.press("n");
  await app.waitUntil(() => app.windowIds().includes("composer"));
});
