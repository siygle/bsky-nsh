import { Image, openUrl, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { PrimaryButton } from "../ui";
import { isMaterial, isOmarchy } from "../look";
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

  const cancel = () => {
    localError.set(null);
    api.cancelSignIn();
  };

  // Material 3 outlined text fields on Android; Omarchy's outlined inputs, corners as the windows'.
  const field = () =>
    isMaterial()
      ? "h-14 rounded-[4px] border border-input px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-2 focus:border-primary"
      : isOmarchy()
        ? "h-9 rounded-(--radius) border border-input px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary"
        : "h-12 rounded-xl border border-border bg-muted px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary";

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
            <PrimaryButton variant="secondary" label="Cancel" onPress={cancel} />
          </View>
        </If>
      </View>
    </View>
  );
}
