import { appInfo, openUrl, platform, Scroll, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import * as api from "../api";
import { appearance, canDeck, layoutPref, oauthClient, setLayout, pollUnread, push, setAppearance, setOAuthClient, stacks, tab, type Appearance } from "../state";
import { Avatar } from "../ui";
import { isOmarchy, look, pressCls, ripple } from "../look";

function Row(props: { label: string; detail?: string; destructive?: boolean; onPress: () => void }) {
  return (
    <View role="button" accessibilityLabel={props.label} onPress={props.onPress} android={ripple()} class={`flex-row items-center border-b border-border px-4 py-4 ${pressCls()}`}>
      <Text classList={{ "text-destructive": !!props.destructive, "text-foreground": !props.destructive }} class="flex-1 text-base">
        {props.label}
      </Text>
      <If when={props.detail}>
        <Text class="text-sm text-muted-foreground">{props.detail}</Text>
      </If>
    </View>
  );
}

const APPEARANCES: Record<Appearance, string> = { system: "System", light: "Light", dark: "Dark" };

async function chooseAppearance() {
  const { action } = await AlertDialog.show({
    title: "Appearance",
    presentation: "actionSheet",
    actions: [
      ...(Object.keys(APPEARANCES) as Appearance[]).map((id) => ({ label: APPEARANCES[id], id })),
      { label: "Cancel", role: "cancel" as const, id: "cancel" },
    ],
  });
  if (action && action in APPEARANCES) setAppearance(action as Appearance);
}

const OAUTH_CLIENTS = { production: "Production (hosted metadata)", localhost: "Localhost development client" } as const;

async function chooseOAuthClient() {
  const { action } = await AlertDialog.show({
    title: "Sign-in client",
    description: "Which OAuth client the next sign-in uses. The localhost development client needs the sign-in link pasted back from the browser.",
    presentation: "actionSheet",
    actions: [
      ...(Object.keys(OAUTH_CLIENTS) as (keyof typeof OAUTH_CLIENTS)[]).map((id) => ({ label: OAUTH_CLIENTS[id], id })),
      { label: "Cancel", role: "cancel" as const, id: "cancel" },
    ],
  });
  if (action && action in OAUTH_CLIENTS) setOAuthClient(action as keyof typeof OAUTH_CLIENTS);
}

export function Settings() {
  const signOut = async () => {
    const { action } = await AlertDialog.show({
      title: "Sign out?",
      actions: [
        { label: "Cancel", role: "cancel", id: "cancel" },
        { label: "Sign out", role: "destructive", id: "out" },
      ],
    });
    if (action !== "out") return;
    await api.logout();
    pollUnread();
    for (const s of Object.values(stacks)) s.setRoutes([{ name: "root" }]);
    tab.set("home");
  };
  return (
    <Scroll class="flex-1 bg-background" testID="settings">
      <If when={api.session()}>
        {(s) => (
          <View class="flex-row items-center gap-3 border-b border-border p-4">
            <Avatar size={48} />
            <View>
              <Text class="text-base font-bold text-foreground">@{s().handle}</Text>
              <Text class="text-sm text-muted-foreground">{s().pds.replace("https://", "")}</Text>
            </View>
          </View>
        )}
      </If>
      <If when={!isOmarchy()}>
        <Row label="Appearance" detail={APPEARANCES[appearance()]} onPress={chooseAppearance} />
      </If>
      <If when={canDeck()}>
        <Row
          label="Layout"
          detail={layoutPref() === "deck" ? "Deck · Switch to classic" : "Classic · Switch to deck"}
          onPress={() => setLayout(layoutPref() === "deck" ? "classic" : "deck")}
        />
      </If>
      <Row label="Languages" onPress={() => push({ name: "languages" })} />
      <If when={!api.session()}>
        <Row label="Sign-in client" detail={OAUTH_CLIENTS[oauthClient()]} onPress={chooseOAuthClient} />
      </If>
      <If when={api.session()}>
        <Row label="Saved posts" onPress={() => push({ name: "saved" })} />
        <Row label="Following feed preferences" onPress={() => push({ name: "feedPrefs" })} />
        <Row label="Thread preferences" onPress={() => push({ name: "threadPrefs" })} />
        <Row label="Feeds" onPress={() => push({ name: "feeds" })} />
        <Row label="Muted words & tags" onPress={() => push({ name: "mutedWords" })} />
        <Row label="Muted accounts" onPress={() => push({ name: "people", kind: "mutes", subject: "" })} />
        <Row label="Blocked accounts" onPress={() => push({ name: "people", kind: "blocks", subject: "" })} />
      </If>
      <Row label="Privacy policy" onPress={() => openUrl("https://bsky.social/about/support/privacy-policy")} />
      <Row label="Terms of service" onPress={() => openUrl("https://bsky.social/about/support/tos")} />
      <Row label="Source code" detail="siygle/bsky-nsh" onPress={() => openUrl("https://github.com/siygle/bsky-nsh")} />
      <Row label="About" detail={`v${appInfo().version} · NSH on ${platform.os} · ${look()} look`} onPress={() => {}} />
      <If when={api.session()}>
        <Row label="Sign out" destructive onPress={signOut} />
      </If>
    </Scroll>
  );
}
