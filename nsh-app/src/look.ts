// Which platform's conventions the UI follows, and the small differences that come from it.
//  - "omarchy":  Linux on an Omarchy (Hyprland) desktop: the desktop's palette, font and window
//                rounding, followed live; no title bar; keyboard first (j/k, numbers, hints).
//  - "material": Android: Material 3 (ripples, FAB shape, snackbar, outlined fields, haptics).
//  - "default":  everything else (iOS, macOS, Windows, other Linux desktops, the web).
import { platform, signal, token } from "nsh";

export type Look = "omarchy" | "material" | "default";

export const look = signal<Look>(platform.os === "android" ? "material" : "default");
export const isOmarchy = () => look() === "omarchy";
export const isMaterial = () => look() === "material";
export const isDesktop = platform.desktop;

/** Pressed/hover feedback as classes: hover fills on desktops, nothing on Android (the ripple does it). */
export function pressCls(kind: "row" | "control" = "row") {
  switch (look()) {
    case "material":
      return "";
    case "omarchy":
      return "hover:bg-muted active:bg-muted";
    default:
      return kind === "row" ? "hover:bg-muted/60 active:bg-muted/60" : "hover:bg-muted active:bg-muted";
  }
}

/** Android's Material ripple, tinted with the theme's foreground. */
export function ripple(borderless = false) {
  const fg = String(token("foreground")).slice(0, 7);
  return { ripple: { color: `${fg}29`, borderless } };
}
