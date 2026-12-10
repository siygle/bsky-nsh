// Shared bits, following bsky-nsh's src/ui.tsx: Icon, Avatar, plus the deck's icon buttons and menu styles.
import { Image, Text, token, View, type ImageAsset, type JSX } from "nsh";
import { MenuItem } from "nsh/base";
import { defaultAvatar, icons } from "./assets";
import { isOmarchy, pressCls } from "./look";

export type IconName = keyof typeof icons;

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return (
    <Image
      src={icons[props.name]}
      style={{ width: props.size ?? 20, height: props.size ?? 20, tintColor: props.color ?? String(token("foreground")) }}
    />
  );
}

/** Round, or as round as the desktop's windows on Omarchy (bsky-nsh's Avatar). */
export function Avatar(props: { src?: ImageAsset; size?: number; onPress?: () => void; label?: string; id?: string }) {
  const size = () => props.size ?? 40;
  return (
    <View onPress={props.onPress} testID={props.id} role={props.onPress ? "button" : undefined} accessibilityLabel={props.label} class="active:opacity-80">
      <Image
        src={props.src || defaultAvatar}
        placeholder={defaultAvatar}
        class={isOmarchy() ? "rounded-(--radius) bg-muted" : "rounded-full bg-muted"}
        style={{ width: size(), height: size(), objectFit: "cover" }}
      />
    </View>
  );
}

const tip = (label: string) => <Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">{label}</Text>;

/** A compact icon button: quiet until hovered. */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: number;
  iconSize?: number;
  disabled?: boolean;
  active?: boolean;
  id?: string;
  tint?: string;
}) {
  const s = () => props.size ?? 28;
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      testID={props.id}
      disabled={props.disabled}
      tooltip={tip(props.label)}
      onPress={props.onPress}
      classList={{ "bg-accent": !!props.active, "opacity-30": !!props.disabled }}
      class={`items-center justify-center rounded-(--radius) ${pressCls("control")}`}
      style={{ width: s(), height: s() }}
    >
      <Icon name={props.icon} size={props.iconSize ?? 16} color={props.tint ?? String(token(props.active ? "primary" : "muted-foreground"))} />
    </View>
  );
}

/** Popup menus: a bordered card on the app's tokens. */
export const MENU_POPUP = "min-w-[210px] rounded-(--radius-card) border border-border bg-background p-1 shadow-lg";
export const MENU_ITEM = "flex-row items-center gap-2.5 rounded-(--radius) px-2.5 py-1.5 hover:bg-muted data-destructive:text-destructive";

export function Item(props: { label: string; icon?: IconName; onSelect: () => void; checked?: boolean | null; destructive?: boolean; disabled?: boolean; keep?: boolean; hint?: string }) {
  return (
    <MenuItem
      onSelect={props.onSelect}
      checked={props.checked ?? undefined}
      destructive={props.destructive}
      disabled={props.disabled}
      closeOnSelect={!props.keep}
      accessibilityLabel={props.label}
      class={`${MENU_ITEM} disabled:opacity-40`}
    >
      <View class="w-4 items-center">
        <If when={props.icon}>{(i) => <Icon name={i()} size={15} color={String(token(props.destructive ? "destructive" : "muted-foreground"))} />}</If>
        <If when={props.checked && !props.icon}>
          <Icon name="check" size={15} color={String(token("primary"))} />
        </If>
      </View>
      <Text classList={{ "text-destructive": !!props.destructive, "text-foreground": !props.destructive }} class="flex-1 text-sm">
        {props.label}
      </Text>
      <If when={props.checked && props.icon}>
        <Icon name="check" size={15} color={String(token("primary"))} />
      </If>
      <If when={props.hint}>
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      </If>
    </MenuItem>
  );
}

export function MenuLabel(props: { children: JSX.Element }) {
  return <Text class="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{props.children}</Text>;
}
