// Shared building blocks: icons, avatar, buttons, headers. Each follows the platform's look (src/look.ts).
import { Image, Text, token, View, type JSX } from "nsh";
import { MenuItem, Switch } from "nsh/base";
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
import dots from "../assets/icons/dots.svg";
import bookmark from "../assets/icons/bookmark.svg";
import bookmarkFill from "../assets/icons/bookmark-fill.svg";
import plus from "../assets/icons/plus.svg";
import refresh from "../assets/icons/refresh.svg";
import chevronLeft from "../assets/icons/chevron-left.svg";
import chevronRight from "../assets/icons/chevron-right.svg";
import trash from "../assets/icons/trash.svg";
import check from "../assets/icons/check.svg";
import columns from "../assets/icons/columns.svg";
import single from "../assets/icons/single.svg";
import compass from "../assets/icons/compass.svg";
import hash from "../assets/icons/hash.svg";
import list from "../assets/icons/list.svg";
import { isMaterial, isOmarchy, pressCls, ripple } from "./look";

export const icons = {
  home, homeFill, search, searchFill, bell, bellFill, person, personFill,
  heart, heartFill, repost, reply, pencil, back, close, personPlus, gear, dots, bookmark, bookmarkFill,
  plus, refresh, chevronLeft, chevronRight, trash, check, columns, single, compass, hash, list,
};
export type IconName = keyof typeof icons;

export function Icon(props: { name: IconName; size?: number; color?: string }) {
  return (
    <Image
      src={icons[props.name]}
      style={{ width: props.size ?? 20, height: props.size ?? 20, tintColor: props.color ?? String(token("foreground")) }}
    />
  );
}

/** Round on phones and the web; on Omarchy as round as the desktop's windows, so a sharp desktop gets square avatars. */
export function Avatar(props: { src?: string; size?: number; onPress?: () => void }) {
  const size = () => props.size ?? 42;
  return (
    <View onPress={props.onPress} class="active:opacity-80">
      <Image
        src={props.src || defaultAvatar}
        placeholder={defaultAvatar}
        class={isOmarchy() ? "rounded-(--radius) bg-muted" : "rounded-full bg-muted"}
        style={{ width: size(), height: size(), objectFit: "cover" }}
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
  hint?: string;
}) {
  const v = () => props.variant ?? "primary";
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      android={ripple()}
      classList={{
        // Omarchy: the shell's controls are outlined, filled only when chosen; corners follow Hyprland.
        "rounded-(--radius-pill)": true,
        "bg-primary": v() === "primary",
        "active:bg-primary/85 hover:bg-primary/90": v() === "primary" && !isMaterial(),
        "bg-secondary": v() === "secondary" && !isOmarchy(),
        "border border-input bg-muted hover:bg-accent": v() === "secondary" && isOmarchy(),
        "border border-border": v() === "outline",
        "active:bg-muted": v() === "outline" && !isMaterial(),
        "px-3 py-1": !!props.small && isOmarchy(),
        "px-4 py-1.5": !!props.small && !isOmarchy(),
        "h-10 px-6": !props.small && isMaterial(),
        "px-5 py-3": !props.small && !isMaterial(),
      }}
      class="flex-row items-center justify-center gap-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Text
        classList={{
          "text-primary-foreground": v() === "primary",
          "text-foreground": v() !== "primary",
          "text-sm": !!props.small || isMaterial(),
          "text-base": !props.small && !isMaterial(),
          "font-medium tracking-wide": isMaterial(),
          "font-semibold": !isMaterial(),
        }}
      >
        {props.label}
      </Text>
      <If when={props.hint && isOmarchy()}>
        <Kbd keys={props.hint!} onAccent={v() === "primary"} />
      </If>
    </View>
  );
}

/** A key hint, as Omarchy's menus show them. */
export function Kbd(props: { keys: string; onAccent?: boolean }) {
  return (
    <View
      classList={{ "border-primary-foreground/40": !!props.onAccent, "border-input": !props.onAccent }}
      class="rounded-[3px] border px-1"
    >
      <Text classList={{ "text-primary-foreground/80": !!props.onAccent, "text-muted-foreground": !props.onAccent }} class="font-mono text-[11px]">
        {props.keys}
      </Text>
    </View>
  );
}

/** A page header for the desktops and the web (Android and iOS show the system's). */
export function Header(props: { title: string; onBack?: () => void; right?: JSX.Element }) {
  return (
    <View
      classList={{ "h-11": isOmarchy(), "h-14": !isOmarchy() }}
      class="flex-row items-center gap-3 border-b border-border bg-background px-4"
    >
      <If when={props.onBack}>
        <View role="button" accessibilityLabel="Back" onPress={() => props.onBack?.()} class={`rounded-(--radius-pill) p-1.5 ${pressCls("control")}`}>
          <Icon name="back" size={isOmarchy() ? 16 : 20} />
        </View>
      </If>
      <Text classList={{ "text-sm font-semibold": isOmarchy(), "text-lg font-bold": !isOmarchy() }} class="line-clamp-1 flex-1 text-foreground">
        {props.title}
      </Text>
      <If when={props.onBack && isOmarchy()}>
        <Kbd keys="Esc" />
      </If>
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

/** A tab strip: Material's primary tabs on Android (indicator under the label, full width);
 *  Omarchy's text tabs with a selected fill elsewhere on the desktop. */
export function TabStrip<T extends string>(props: {
  tabs: readonly T[];
  value: T;
  label: (t: T) => string;
  onChange: (t: T) => void;
  keys?: boolean;
}) {
  return (
    <View
      classList={{ "gap-1 px-3 py-2": isOmarchy() }}
      class="flex-row border-b border-border bg-background"
    >
      <Each of={[...props.tabs]}>
        {(t, i) => (
          <View
            role="tab"
            accessibilityLabel={props.label(t())}
            accessibilityState={{ selected: props.value === t() }}
            onPress={() => props.onChange(t())}
            android={ripple()}
            classList={{ "bg-accent": isOmarchy() && props.value === t() }}
            class={`flex-row items-center gap-2 ${isOmarchy() ? "rounded-(--radius) px-3 py-1 hover:bg-muted" : `flex-1 justify-center pt-3 ${pressCls()}`}`}
          >
            <View class="items-center">
              <Text
                classList={{
                  "text-foreground": props.value === t(),
                  "text-muted-foreground": props.value !== t(),
                  "text-sm font-medium": isOmarchy() || isMaterial(),
                  "text-[15px] font-semibold": !isOmarchy() && !isMaterial(),
                  "pb-2.5": !isOmarchy(),
                  "text-primary": isMaterial() && props.value === t(),
                }}
              >
                {props.label(t())}
              </Text>
              <If when={!isOmarchy()}>
                <View
                  classList={{ "bg-primary": props.value === t(), "h-[3px] w-12 rounded-full": !isMaterial(), "h-[3px] w-full rounded-t-full": isMaterial() }}
                />
              </If>
            </View>
            <If when={isOmarchy() && props.keys}>
              <Text class="font-mono text-[11px] text-muted-foreground">{i() + 1}</Text>
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}

export function displayName(p: { displayName?: string; handle: string }) {
  return p.displayName?.trim() || p.handle;
}

/** A setting that is on or off: the label, then the platform's switch (Material 3's, Omarchy's squared one). */
export function ToggleRow(props: { label: string; detail?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <View class="flex-row items-center gap-3 border-b border-border px-4 py-3">
      <View class="flex-1">
        <Text class="text-base text-foreground">{props.label}</Text>
        <If when={props.detail}>
          <Text class="text-sm text-muted-foreground">{props.detail}</Text>
        </If>
      </View>
      <Switch
        checked={props.checked}
        disabled={props.disabled}
        accessibilityLabel={props.label}
        onChange={({ checked }) => props.onChange(checked)}
        trackClass={
          isMaterial()
            ? "h-8 w-[52px] justify-center rounded-full border-2 border-border bg-muted px-1 checked:border-primary checked:bg-primary disabled:opacity-40"
            : isOmarchy()
              ? "h-5 w-9 justify-center rounded-(--radius) border border-input px-0.5 checked:border-primary checked:bg-primary disabled:opacity-40"
              : "h-[31px] w-[51px] justify-center rounded-full bg-muted px-0.5 checked:bg-primary disabled:opacity-40"
        }
        thumbClass={
          isMaterial()
            ? "h-4 w-4 rounded-full bg-muted-foreground checked:h-6 checked:w-6 checked:translate-x-5 checked:bg-primary-foreground"
            : isOmarchy()
              ? "h-3.5 w-3.5 rounded-(--radius) bg-muted-foreground checked:translate-x-4 checked:bg-primary-foreground"
              // The iOS-style white thumb disappears on the light grey track in light mode and is shadowed in
              // dark: muted-foreground reads on the track in both (contrast 3.9:1 light, 5.3:1 dark).
              : "h-[27px] w-[27px] rounded-full bg-muted-foreground checked:translate-x-5 checked:bg-primary-foreground"
        }
      />
    </View>
  );
}

const tip = (label: string) => <Text class="rounded-md bg-foreground px-2 py-1 text-xs text-background">{label}</Text>;

/** A compact icon button with a tooltip: quiet until hovered (the deck's column headers and rail). */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: number;
  iconSize?: number;
  disabled?: boolean;
  active?: boolean;
  id?: string;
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
      <Icon name={props.icon} size={props.iconSize ?? 16} color={String(token(props.active ? "primary" : "muted-foreground"))} />
    </View>
  );
}

/** Popup menus (`Menu`'s `popupClass`): a bordered card on the app's tokens. */
export const MENU_POPUP = "min-w-[210px] rounded-(--radius-card) border border-border bg-background p-1 shadow-lg";

export function MenuEntry(props: { label: string; icon?: IconName; onSelect: () => void; checked?: boolean; destructive?: boolean; disabled?: boolean; hint?: string }) {
  return (
    <MenuItem
      onSelect={props.onSelect}
      checked={props.checked}
      destructive={props.destructive}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      class="flex-row items-center gap-2.5 rounded-(--radius) px-2.5 py-1.5 hover:bg-muted disabled:opacity-40"
    >
      <View class="w-4 items-center">
        <If when={props.icon}>{(i) => <Icon name={i()} size={15} color={String(token(props.destructive ? "destructive" : "muted-foreground"))} />}</If>
        <If when={props.checked && !props.icon}>
          <Icon name="check" size={15} color={String(token("primary"))} />
        </If>
      </View>
      <Text classList={{ "text-destructive": !!props.destructive, "text-foreground": !props.destructive }} class="line-clamp-1 flex-1 text-sm">
        {props.label}
      </Text>
      <If when={props.hint}>
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      </If>
    </MenuItem>
  );
}

export function MenuLabel(props: { children: JSX.Element }) {
  return <Text class="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{props.children}</Text>;
}
