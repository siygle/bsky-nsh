import { Clipboard, Image, openUrl, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { oauthClient, pollUnread, push, showToast } from "../state";
import { PrimaryButton, TabStrip } from "../ui";
import { fieldCls } from "../look";
import logo from "../../assets/logo.png";

/** Sign in with Bluesky (AT Protocol OAuth): the user signs in on their server's page in the browser,
 *  which sends them back to the app (App.tsx's `UrlScheme` listener finishes the sign-in). */
type Mode = "oauth" | "password";
const MODE_LABELS: Record<Mode, string> = { oauth: "OAuth", password: "App Password" };
const mode = signal<Mode>("oauth");
const APP_PASSWORDS_URL = "https://bsky.app/settings/app-passwords";

export function Login() {
  const input = signal("");
  const identifier = signal("");
  const appPassword = signal("");
  const code = signal("");
  const busy = signal(false);
  const localError = signal<string | null>(null);
  const error = () => localError() ?? api.signInError();

  const submit = async () => {
    busy.set(true);
    localError.set(null);
    try {
      const url = await api.startSignIn(input());
      const { opened } = await openUrl(url);
      if (!opened) {
        await api.cancelSignIn();
        localError.set("Couldn't open your browser.");
      }
    } catch (e) {
      localError.set((e as Error).message);
    } finally {
      busy.set(false);
    }
  };

  const pasted = signal("");
  const complete = async () => {
    localError.set(null);
    await api.completePastedCallback(pasted());
  };
  const paste = async () => {
    const text = await Clipboard.readText().catch(() => "");
    if (text) pasted.set(text.trim());
  };

  const submitPassword = async () => {
    busy.set(true);
    localError.set(null);
    try {
      if (await api.signInWithPassword(identifier(), appPassword(), code())) {
        appPassword.set("");
        code.set("");
        showToast(`Signed in as @${api.session()!.handle}`);
        pollUnread();
      }
    } finally {
      busy.set(false);
    }
  };

  const cancel = () => {
    localError.set(null);
    api.cancelSignIn();
  };

  const field = fieldCls;

  return (
    <View class="flex-1 items-center justify-center bg-background p-6">
      <View class="w-full max-w-[400px] gap-4">
        <View class="items-center gap-3 pb-4">
          <Image src={logo} style={{ width: 64, height: 56 }} />
          <Text class="text-2xl font-bold text-foreground">Sign in to Bluesky</Text>
          <If when={mode() === "oauth"}>
            <Text class="text-center text-sm text-muted-foreground">You'll sign in on your server's page in your browser.</Text>
          </If>
        </View>
        <TabStrip
          tabs={["oauth", "password"] as Mode[]}
          value={mode()}
          label={(m) => MODE_LABELS[m]}
          onChange={(m) => {
            mode.set(m);
            localError.set(null);
            api.signInError.set(null);
          }}
        />
        <If when={mode() === "password"}>
          <View class="gap-4">
            <Text class="text-center text-sm text-muted-foreground">
              Use an App Password, not your main password. Make one at{" "}
              <Text class="text-primary" onPress={() => openUrl(APP_PASSWORDS_URL)}>bsky.app/settings/app-passwords</Text>.
            </Text>
            <View class="gap-1">
              <Text class="text-sm font-semibold text-muted-foreground">Handle or email</Text>
              <Input
                class={field()}
                placeholder="alice.bsky.social"
                value={identifier()}
                onChange={({ value }) => identifier.set(value)}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                testID="identifier"
              />
            </View>
            <View class="gap-1">
              <Text class="text-sm font-semibold text-muted-foreground">App Password</Text>
              <Input
                class={field()}
                placeholder="xxxx-xxxx-xxxx-xxxx"
                value={appPassword()}
                onChange={({ value }) => appPassword.set(value)}
                onSubmit={submitPassword}
                masked
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                returnKeyType="go"
                testID="app-password"
              />
            </View>
            <If when={api.needsCode()}>
              <View class="gap-1">
                <Text class="text-sm font-semibold text-muted-foreground">Email code</Text>
                <Input
                  class={field()}
                  placeholder="XXXXX-XXXXX"
                  value={code()}
                  onChange={({ value }) => code.set(value)}
                  onSubmit={submitPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="one-time-code"
                  testID="email-code"
                />
              </View>
            </If>
            <If when={error()}>
              <Text class="text-sm text-destructive">{error()}</Text>
            </If>
            <PrimaryButton label={busy() ? "Signing in…" : "Sign in"} disabled={busy()} onPress={submitPassword} />
          </View>
        </If>
        <If when={mode() === "oauth"}>
        <If
          when={api.waitingFor()}
          else={
            <View class="gap-4">
              <View class="gap-1">
                <Text class="text-sm font-semibold text-muted-foreground">Handle or server</Text>
                <Input
                  class={field()}
                  placeholder="alice.bsky.social (blank: bsky.social)"
                  value={input()}
                  onChange={({ value }) => input.set(value)}
                  onSubmit={submit}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  returnKeyType="go"
                  testID="handle"
                />
              </View>
              <If when={error()}>
                <Text class="text-sm text-destructive">{error()}</Text>
              </If>
              <PrimaryButton label={busy() ? "Opening…" : "Sign in with Bluesky"} disabled={busy()} onPress={submit} />
            </View>
          }
        >
          <View class="items-center gap-4">
            <Text class="text-base text-foreground">Waiting for your browser…</Text>
            <If when={oauthClient() === "localhost"}>
              <View class="w-full gap-2">
                <Text class="text-sm text-muted-foreground">
                  Localhost development client: the browser ends on a page that can't load (http://127.0.0.1/callback?…). Copy that
                  address from the address bar and paste it here.
                </Text>
                <Input
                  class={field()}
                  placeholder="http://127.0.0.1/callback?code=…&state=…"
                  value={pasted()}
                  onChange={({ value }) => pasted.set(value)}
                  onSubmit={complete}
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID="pasted-callback"
                />
                <View class="flex-row justify-center gap-2">
                  <PrimaryButton small variant="outline" label="Paste" onPress={paste} />
                  <PrimaryButton small label="Complete sign-in" disabled={!pasted().trim()} onPress={complete} />
                </View>
                <If when={error()}>
                  <Text class="text-sm text-destructive">{error()}</Text>
                </If>
              </View>
            </If>
            <PrimaryButton variant="secondary" label="Cancel" onPress={cancel} />
          </View>
        </If>
        </If>
        <PrimaryButton small variant="outline" label="Settings" onPress={() => push({ name: "settings" })} />
      </View>
    </View>
  );
}
