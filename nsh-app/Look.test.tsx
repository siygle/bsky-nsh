// Screenshots of the real window, for checking the look by eye:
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
