// Follows the Omarchy desktop: its palette (colors.toml), Hyprland's window rounding and the
// desktop font, live. It reacts to events (inotify on Omarchy's state, Hyprland's event socket)
// and never polls, as Omarchy asks of long-running programs.
import { appInfo, cleanup, platform, setTheme, type Theme } from "nsh";
import fs from "fs/promises";
import os from "os";
import process from "process";
import baseTheme from "../theme.json";
import { look } from "./look";

export type Colors = Record<string, string>;

/** Reads colors.toml: `key = "#hex"`, bare `key = #hex`, trailing comments and comment lines. */
export function parseColorsToml(text: string): Colors {
  const out: Colors = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("[")) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    const q = v[0];
    if (q === '"' || q === "'") v = v.slice(1, v.indexOf(q, 1) > 0 ? v.indexOf(q, 1) : undefined);
    else v = v.split(/\s+/)[0];
    out[m[1]] = v;
  }
  return out;
}

const hex = (c: string) => {
  let h = c.replace("#", "");
  if (h.length === 3) h = [...h].map((x) => x + x).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** `a` over `b` at weight `t` (0..1). */
export const mix = (a: string, b: string, t: number) => {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v * t + y[i] * (1 - t)));
};
const luminance = (c: string) => {
  const [r, g, b] = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The app's theme in Omarchy's palette: the same tokens the classes name, one appearance (Omarchy's). */
export function omarchyTheme(c: Colors, rounding: number, font?: string): Theme {
  const bg = c.background ?? "#121212";
  const fg = c.foreground ?? "#bebebe";
  const accent = c.accent ?? c.blue ?? "#7aa2f7";
  const tokens: Record<string, string> = {
    background: bg,
    foreground: fg,
    card: bg,
    "card-foreground": fg,
    popover: bg,
    "popover-foreground": fg,
    primary: accent,
    // As Omarchy's app template: black or white, whichever reads on the accent.
    "primary-foreground": luminance(accent) > 0.179 ? "#000000" : "#ffffff",
    // The shell's control fills: foreground at 8% for hover, 18% for selected.
    secondary: mix(fg, bg, 0.08),
    "secondary-foreground": fg,
    muted: mix(fg, bg, 0.08),
    "muted-foreground": mix(fg, bg, 0.62),
    accent: mix(fg, bg, 0.18),
    "accent-foreground": fg,
    border: mix(fg, bg, 0.16),
    input: mix(fg, bg, 0.4),
    ring: accent,
    destructive: c.red ?? "#e11d48",
    like: c.magenta ?? c.red ?? "#ec4899",
    repost: c.green ?? "#13b981",
  };
  const base = (baseTheme as Theme).cssVars;
  const r = `${Math.max(0, rounding)}px`;
  return {
    cssVars: {
      theme: {
        ...base.theme,
        radius: r,
        // Omarchy's windows are as round as Hyprland makes them; so are the app's pills and cards.
        "radius-pill": r,
        "radius-card": r,
        ...(font ? { "font-sans": font, "font-mono": font } : {}),
      },
      light: { ...base.light, ...tokens },
      dark: { ...base.dark, ...tokens },
    },
  };
}

// ---- reading the desktop ----

const env = () => process.env;
const home = () => os.homedir();
const stateDir = () => `${home()}/.local/state/omarchy/current`;
const colorsPath = () => `${stateDir()}/theme/colors.toml`;

/** The rounding in `hyprctl getoption decoration…rounding` output: JSON (`{"option": …, "int": 20, "set": true}`)
 *  or the plain text (`int: 20`, `set: true`). `undefined` when there is no value ("no such option", errors). */
export function parseRounding(stdout: string): number | undefined {
  const text = stdout.trim();
  if (!text || /no such option|unknown|error/i.test(text)) return undefined;
  try {
    const v = JSON.parse(text) as { int?: unknown; float?: unknown };
    const n = typeof v.int === "number" ? v.int : typeof v.float === "number" ? v.float : undefined;
    return n === undefined ? undefined : Math.max(0, n);
  } catch {
    // plain text
  }
  const m = /^(?:int|float):\s*(-?\d+(?:\.\d+)?)\s*$/m.exec(text);
  return m ? Math.max(0, Number(m[1])) : undefined;
}

/** The last rounding read successfully; a failed read keeps it rather than dropping to 0. */
let lastRounding: number | undefined;

/** Test hook: forget the last rounding read. */
export function resetRounding() {
  lastRounding = undefined;
}

/** Hyprland's window rounding. The option is `decoration:rounding` with the old (hyprlang) config and
 *  `decoration.rounding` with the Lua config (Hyprland 0.55+); on Hyprland 0.57 both spellings answer. `-j` gives JSON.
 *  hyprctl sometimes takes seconds or fails ("Hyprland IPC didn't respond in time"): then the last good value stays,
 *  so a failed read never turns rounded corners square. */
async function rounding(): Promise<number> {
  for (const option of ["decoration:rounding", "decoration.rounding"]) {
    try {
      const r = await process.run("hyprctl", ["-j", "getoption", option], { timeoutMs: 5000 });
      const n = r.code === 0 ? parseRounding(r.stdout) : undefined;
      if (n !== undefined) {
        if (n !== lastRounding) console.debug(`omarchy: rounding ${n} (${option})`);
        lastRounding = n;
        return n;
      }
      console.warn(`omarchy: no rounding in hyprctl getoption ${option} (exit ${r.code}): ${r.stdout.trim()}`);
    } catch (e) {
      // not Hyprland, not granted, or timed out
      console.warn(`omarchy: hyprctl getoption ${option} failed`, e);
    }
  }
  return keptRounding(undefined, lastRounding);
}

/** A read's value, or the last good one when the read failed, or 0 before any good read. */
export function keptRounding(read: number | undefined, previous: number | undefined): number {
  return read ?? previous ?? 0;
}

async function desktopFont(): Promise<string | undefined> {
  // fontconfig's monospace is the font `omarchy font set` sets "everywhere".
  try {
    const r = await process.run("fc-match", ["monospace", "-f", "%{family}"], { timeoutMs: 2000 });
    return r.stdout.split(",")[0].trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Whether this is an Omarchy desktop: Linux, Hyprland, and Omarchy's current theme on disk. */
export async function detect(): Promise<boolean> {
  try {
    // The platform the app runs as (a test may run it as iOS on this machine), then the desktop.
    if (platform.os !== "linux" || process.platform !== "linux") return false;
    if (!/hyprland/i.test(env().XDG_CURRENT_DESKTOP ?? "")) return false;
    return await fs.exists(colorsPath());
  } catch {
    return false;
  }
}

export async function applyOmarchy() {
  const [text, r, font] = await Promise.all([fs.readFile(colorsPath(), "utf8"), rounding(), desktopFont()]);
  setTheme(omarchyTheme(parseColorsToml(text), r, font));
}

/** Detects Omarchy and, there, applies its look and follows it live. Elsewhere does nothing. */
export async function followOmarchy() {
  if (!(await detect())) return;
  try {
    await applyOmarchy();
  } catch (e) {
    console.warn("omarchy: could not read the theme", e);
    return;
  }
  look.set("omarchy");

  // No `cwd` for these children: they only read (inotify on Omarchy's state, a socket read), and the app's data
  // directory (`process.dataDir`) may not exist yet at launch, which fails the spawn with
  // "cwd must be an existing directory". Without `cwd` the child runs in the app's default directory.

  let timer = 0;
  const again = () => {
    clearTimeout(timer);
    // A theme switch replaces files in a burst; take the end of it.
    timer = setTimeout(() => applyOmarchy().catch((e) => console.warn("omarchy:", e)), 150);
  };
  let retry = 0;
  const againAndRetry = () => {
    again();
    clearTimeout(retry);
    // A reload may still be settling when `configreloaded` arrives: read once more a little later.
    retry = setTimeout(() => applyOmarchy().catch((e) => console.warn("omarchy:", e)), 1000);
  };

  // Theme and font switches: `omarchy theme set` moves a new theme directory into place,
  // `omarchy font set` rewrites fontconfig's fonts.conf.
  try {
    const dirs = [stateDir(), `${home()}/.config/fontconfig`];
    const watch = process.spawn("inotifywait", ["-m", "-q", "-e", "moved_to,close_write,create", "--format", "%f", ...dirs], { lines: true });
    watch.on("stdout", (name) => {
      if (name === "theme" || name === "theme.name" || name === "fonts.conf") again();
    });
    cleanup(() => watch.kill());
  } catch (e) {
    console.warn("omarchy: no live theme updates (inotifywait)", e);
  }

  // Rounding changes: Hyprland announces `configreloaded` on its event socket once new values apply.
  const sig = env().HYPRLAND_INSTANCE_SIGNATURE;
  const runtime = env().XDG_RUNTIME_DIR;
  if (sig && runtime) {
    try {
      const events = process.spawn("socat", ["-U", "-", `UNIX-CONNECT:${runtime}/hypr/${sig}/.socket2.sock`], { lines: true });
      events.on("stdout", (line) => {
        if (line.startsWith("configreloaded")) againAndRetry();
      });
      cleanup(() => events.kill());
    } catch (e) {
      console.warn("omarchy: no live rounding updates (socat)", e);
    }
  }
}

/** Brings the app's window to the front on Hyprland. A second launch (the launcher) hands over to the running
 *  app without the launcher's activation token, so a Wayland focus request only marks the window urgent there:
 *  Hyprland itself has to focus it, switching to its workspace. */
export async function focusOnHyprland() {
  if (process.platform !== "linux" || !env().HYPRLAND_INSTANCE_SIGNATURE) return;
  // Dots left unescaped: a backslash would need escaping in Lua but not for `focuswindow`, and they match themselves.
  const cls = `class:^${appInfo().id ?? ""}$`;
  try {
    // Hyprland's Lua config takes Lua dispatchers; older ones the classic `focuswindow`.
    const r = await process.run("hyprctl", ["dispatch", `hl.dsp.focus({ window = '${cls}' })`], { timeoutMs: 5000 });
    if (r.code !== 0 || !/^ok/.test(r.stdout.trim())) await process.run("hyprctl", ["dispatch", "focuswindow", cls], { timeoutMs: 5000 });
  } catch (e) {
    console.warn("omarchy: hyprctl focus failed", e);
  }
}
