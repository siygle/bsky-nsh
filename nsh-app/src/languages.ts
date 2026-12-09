// Language settings, kept on the device as the official app keeps them: the languages the user reads
// (custom feeds ask for them and are filtered by them) and the language their posts are tagged with.
import { locale, signal, Storage } from "nsh";
import type * as T from "./types";

const KEY = "bsky.languages";

/** The languages offered, by ISO 639-1 code. */
export const LANGUAGES = [
  "en", "zh", "ja", "ko", "es", "pt", "fr", "de", "it", "nl", "sv", "pl", "uk", "ru", "tr", "ar", "hi", "id", "vi", "th",
] as const;

/** Names used where `Intl.DisplayNames` is missing (the GPUI host), in English as the app's UI. */
const NAMES: Record<(typeof LANGUAGES)[number], string> = {
  en: "English",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  pt: "Portuguese",
  fr: "French",
  de: "German",
  it: "Italian",
  nl: "Dutch",
  sv: "Swedish",
  pl: "Polish",
  uk: "Ukrainian",
  ru: "Russian",
  tr: "Turkish",
  ar: "Arabic",
  hi: "Hindi",
  id: "Indonesian",
  vi: "Vietnamese",
  th: "Thai",
};

export function languageName(code: string) {
  try {
    const Names = (Intl as unknown as { DisplayNames?: new (l: string[], o: object) => { of(c: string): string | undefined } }).DisplayNames;
    if (Names) {
      const name = new Names([locale()], { type: "language" }).of(code);
      // Some engines echo the code back when they don't know it.
      if (name && name !== code) return name;
    }
  } catch {
    // no names for this locale
  }
  return NAMES[code as keyof typeof NAMES] ?? code;
}

const deviceLanguage = () => (locale().split("-")[0] || "en").toLowerCase();

/** The languages the user reads; [] until loaded means the device's. */
export const contentLanguages = signal<string[]>([deviceLanguage()]);
/** The language new posts are tagged with. */
export const postLanguage = signal<string>(deviceLanguage());

export async function loadLanguages() {
  try {
    const v = JSON.parse((await Storage.getItem(KEY)) ?? "null") as { content?: string[]; post?: string } | null;
    if (Array.isArray(v?.content) && v.content.length) contentLanguages.set(v.content);
    if (typeof v?.post === "string" && v.post) postLanguage.set(v.post);
  } catch {
    // unreadable: the device's
  }
}

function save() {
  Storage.setItem(KEY, JSON.stringify({ content: contentLanguages(), post: postLanguage() })).catch(() => {});
}

/** Turns a content language on or off; at least one stays on. */
export function toggleContentLanguage(code: string, on: boolean) {
  const cur = contentLanguages();
  const next = on ? [...new Set([...cur, code])] : cur.filter((c) => c !== code);
  if (!next.length) return;
  contentLanguages.set(next);
  save();
}

export function setPostLanguage(code: string) {
  postLanguage.set(code);
  save();
}

const inLanguage = (tag: string, langs: string[]) => {
  const t = tag.toLowerCase();
  return langs.some((l) => t === l || t.startsWith(`${l}-`));
};

/** A custom feed's posts in the user's languages, as the official app filters them. Posts that declare one
 *  language are judged by it; others (none, or several) stay, as the official app's language detection isn't here.
 *  A page the filter would empty is shown whole, so something always shows. */
export function preferredLanguageOnly(items: T.FeedViewPost[], langs: string[]): T.FeedViewPost[] {
  if (!langs.length) return items;
  const kept = items.filter((i) => {
    const tags = (i.post.record as { langs?: unknown }).langs;
    return !Array.isArray(tags) || tags.length !== 1 || inLanguage(String(tags[0]), langs);
  });
  return kept.length ? kept : items;
}
