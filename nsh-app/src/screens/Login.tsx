import { Clipboard, Image, openUrl, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { oauthClient, push } from "../state";
import { PrimaryButton } from "../ui";
import { fieldCls } from "../look";
import logo from "../../assets/logo.png";

/** Sign in with Bluesky (AT Protocol OAuth): the user signs in on their server's page in the browser,
 *  which sends them back to the app (App.tsx's `UrlScheme` listener finishes the sign-in). */
export function Login() {
  const input = signal("");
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
          <Text class="text-center text-sm text-muted-foreground">You'll sign in on your server's page in your browser.</Text>
        </View>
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
        <PrimaryButton small variant="outline" label="Settings" onPress={() => push({ name: "settings" })} />
      </View>
    </View>
  );
}
