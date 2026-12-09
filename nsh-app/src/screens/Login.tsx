import { Image, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { pollUnread, showToast } from "../state";
import { PrimaryButton } from "../ui";
import { isMaterial, isOmarchy } from "../look";
import logo from "../../assets/logo.png";

/** Sign in with a handle and an app password (Settings → Privacy and security → App passwords). */
export function Login(props: { onDone?: () => void }) {
  const service = signal(api.DEFAULT_SERVICE.replace("https://", ""));
  const identifier = signal("");
  const password = signal("");
  const code = signal("");
  const needsCode = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);

  const submit = async () => {
    if (!identifier() || !password()) return error.set("Enter your handle and password.");
    busy.set(true);
    error.set(null);
    try {
      await api.login(identifier(), password(), service(), code() || undefined);
      showToast(`Signed in as @${api.session()!.handle}`);
      pollUnread();
      props.onDone?.();
    } catch (e) {
      if (e instanceof api.XrpcError && e.error === "AuthFactorTokenRequired") {
        needsCode.set(true);
        error.set("Check your email for a sign-in code.");
      } else error.set((e as Error).message);
    } finally {
      busy.set(false);
    }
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
          <Text class="text-center text-sm text-muted-foreground">Use an app password for the safest sign-in.</Text>
        </View>
        <View class="gap-1">
          <Text class="text-sm font-semibold text-muted-foreground">Hosting provider</Text>
          <Input class={field()} value={service()} onChange={({ value }) => service.set(value)} autoCapitalize="none" autoCorrect={false} keyboardType="url" testID="service" />
        </View>
        <View class="gap-1">
          <Text class="text-sm font-semibold text-muted-foreground">Account</Text>
          <Input
            class={field()}
            placeholder="Username or email address"
            value={identifier()}
            onChange={({ value }) => identifier.set(value)}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            testID="identifier"
          />
          <Input
            class={field()}
            placeholder="Password"
            masked
            value={password()}
            onChange={({ value }) => password.set(value)}
            onSubmit={submit}
            autoComplete="password"
            returnKeyType="go"
            testID="password"
          />
          <If when={needsCode()}>
            <Input class={field()} placeholder="Sign-in code" value={code()} onChange={({ value }) => code.set(value)} autoCapitalize="characters" testID="code" />
          </If>
        </View>
        <If when={error()}>
          <Text class="text-sm text-destructive">{error()}</Text>
        </If>
        <PrimaryButton label={busy() ? "Signing in…" : "Sign in"} disabled={busy()} onPress={submit} />
      </View>
    </View>
  );
}
