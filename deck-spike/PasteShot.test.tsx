import { open, test } from "nsh/test";
const OUT = "/workspace/deck-spike-dist/screens";
test("composer with pasted images", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, platform: "linux", storage: { "spike.desktop": "1" } });
  await app.waitFor("id:classic-deck");
  await app.press("id:classic-deck");
  await app.press("id:rail-compose");
  await app.waitFor("id:composer-input");
  await app.type("id:composer-input", "Pasted two screenshots with Cmd+V.");
  await app.paste("id:composer-input", { files: ["clip.png", "clip2.jpg"] });
  await app.waitFor("id:composer-images");
  await app.wait(500);
  await app.screenshot(`${OUT}/12-composer-pasted-images.png`);
  await app.paste("id:composer-input", { files: ["clip.png", "clip2.jpg", "clip.png"] });
  await app.wait(400);
  await app.screenshot(`${OUT}/13-composer-limit-error.png`);
});
test("discard question", async () => {
  const app = await open("./App.tsx", { width: 1280, height: 820, platform: "linux", storage: { "spike.desktop": "1" } });
  await app.waitFor("id:classic-deck");
  await app.press("id:classic-deck");
  await app.press("id:rail-compose");
  await app.waitFor("id:composer-input");
  await app.type("id:composer-input", "unsaved draft");
  await app.keyboard.press("escape");
  await app.wait(500);
  await app.screenshot(`${OUT}/14-composer-discard.png`);
});
