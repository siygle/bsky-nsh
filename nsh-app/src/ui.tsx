// Shared building blocks: icons, avatar, buttons, headers.
import { Image, Text, token, View, type JSX } from "nsh";
import defaultAvatar from "../assets/default-avatar.png";
import home from "../assets/icons/home.svg";
import homeFill from "../assets/icons/home-fill.svg";
import search from "../assets/icons/search.svg";
import searchFill from "../assets/icons/search-fill.svg";
import bell from "../assets/icons/bell.svg";
import bellFill from "../assets/icons/bell-fill.svg";
import person from "../assets/icons/person.svg";
import personFill from "../assets/icons/person-fill.svg";
import heart from "../assets/icons/heart.svg";
import heartFill from "../assets/icons/heart-fill.svg";
import repost from "../assets/icons/repost.svg";
import reply from "../assets/icons/reply.svg";
import pencil from "../assets/icons/pencil.svg";
import back from "../assets/icons/back.svg";
import close from "../assets/icons/close.svg";
import personPlus from "../assets/icons/person-plus.svg";
import gear from "../assets/icons/gear.svg";

export const icons = {
  home, homeFill, search, searchFill, bell, bellFill, person, personFill,
  heart, heartFill, repost, reply, pencil, back, close, personPlus, gear,
};
export type IconName = keyof typeof icons;

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return (
    <Image
      src={icons[props.name]}
      style={{ width: props.size ?? 20, height: props.size ?? 20, tintColor: props.color ?? token("foreground") }}
    />
  );
}

export function Avatar(props: { src?: string; size?: number; onPress?: () => void }) {
  return (
    <View onPress={props.onPress} class="active:opacity-80">
      <Image
        src={props.src || defaultAvatar}
        placeholder={defaultAvatar}
        style={{ width: props.size ?? 42, height: props.size ?? 42, borderRadius: 999, objectFit: "cover" }}
        class="bg-muted"
      />
    </View>
  );
}

export function PrimaryButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "outline";
  small?: boolean;
}) {
  const v = () => props.variant ?? "primary";
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      classList={{
        "bg-primary active:bg-primary/85": v() === "primary",
        "bg-secondary active:bg-secondary/70": v() === "secondary",
        "border border-border active:bg-muted": v() === "outline",
        "px-4 py-1.5": !!props.small,
        "px-5 py-3": !props.small,
      }}
      class="items-center justify-center rounded-full disabled:opacity-50"
    >
      <Text
        classList={{
          "text-primary-foreground": v() === "primary",
          "text-foreground": v() !== "primary",
          "text-sm": !!props.small,
          "text-base": !props.small,
        }}
        class="font-semibold"
      >
        {props.label}
      </Text>
    </View>
  );
}

/** A page header for the desktops and the web (iOS and Android show the system's). */
export function Header(props: { title: string; onBack?: () => void; right?: JSX.Element }) {
  return (
    <View class="h-14 flex-row items-center gap-3 border-b border-border bg-background px-4">
      <If when={props.onBack}>
        <View role="button" accessibilityLabel="Back" onPress={() => props.onBack?.()} class="rounded-full p-1.5 active:bg-muted">
          <Icon name="back" size={20} />
        </View>
      </If>
      <Text class="line-clamp-1 flex-1 text-lg font-bold text-foreground">
        {props.title}
      </Text>
      {props.right}
    </View>
  );
}

export function Spinner() {
  return (
    <View class="items-center p-6">
      <View class="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </View>
  );
}

export function ErrorText(props: { error: unknown; onRetry?: () => void }) {
  return (
    <View class="items-center gap-3 p-6">
      <Text class="text-center text-muted-foreground">
        {props.error instanceof Error ? props.error.message : String(props.error)}
      </Text>
      <If when={props.onRetry}>
        <PrimaryButton small variant="secondary" label="Try again" onPress={() => props.onRetry?.()} />
      </If>
    </View>
  );
}

export function displayName(p: { displayName?: string; handle: string }) {
  return p.displayName?.trim() || p.handle;
}
