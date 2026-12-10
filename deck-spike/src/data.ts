// Realistic fake data, deterministic per (column, index): the same row is the same on every render and in the detail window.
import type { ImageAsset } from "nsh";
import { avatars, banners, cards, pictures } from "./assets";

export interface Author {
  n: number; // index into AUTHORS
  name: string;
  handle: string;
  avatar: ImageAsset;
  banner: ImageAsset;
  bio: string;
  followers: number;
  following: number;
  posts: number;
}

const RAW: [string, string, string][] = [
  ["Maya Okafor", "maya.codes", "Rust & type systems. Building tools for people who read compiler errors for fun. she/her"],
  ["Daniel Weiss", "dweiss.dev", "Staff engineer. Distributed systems, bad puns, good coffee. Berlin."],
  ["Jun Lim 林俊", "junlim.tw", "台北 · 前端工程師 · 假日爬山 🥾 Taipei-based frontend dev."],
  ["Sofía Navarro", "sofia.navarro.es", "Science communicator. Astronomy, octopuses and the occasional rant about peer review."],
  ["The Daily Brief", "dailybrief.news", "Independent newsroom. 6 stories, 6 minutes, every morning. No paywall."],
  ["Priya Raman", "priya.design", "Product designer @ small studio. Type nerd. Opinions on kerning are my own."],
  ["Chris Holloway", "cholloway.bsky.social", "Dad, cyclist, amateur baker. Sourdough updates inbound."],
  ["Eva Lindqvist", "eva.lindqvist.se", "Marine biologist. Currently somewhere cold with a very large net."],
  ["Lucas Moreau", "lucasm.fr", "Game dev. Shipping a tiny puzzle game this year (I promise)."],
  ["OmarBashir", "omar.bashir.eng", "Embedded systems. Soldering iron is my love language."],
  ["Pixel Pete", "pixelpete.art", "Pixel art every day. Commissions open. 🎨"],
  ["Rosa Santos", "rosa.writes", "Novelist. Writing the second book and procrastinating beautifully."],
];

export const AUTHORS: Author[] = RAW.map(([name, handle, bio], n) => ({
  n,
  name,
  handle,
  bio,
  avatar: avatars[n % avatars.length],
  banner: banners[n % banners.length],
  followers: [12400, 3120, 880, 56300, 241000, 7450, 410, 18900, 2230, 1290, 33800, 5120][n],
  following: [412, 380, 206, 1204, 55, 689, 301, 940, 150, 77, 612, 1022][n],
  posts: [4210, 1893, 702, 9340, 18220, 3011, 1204, 2788, 1456, 987, 6502, 2310][n],
}));

export const ME: Author = AUTHORS[0];

const TEXTS = [
  "Shipped the new build pipeline today. Cold builds went from 4 minutes to 38 seconds. Never underestimate how much a good cache key is worth.",
  "unpopular opinion: the best code review comment is a question, not a command.",
  "Reading list for the weekend: a long piece on how octopuses edit their own RNA, plus two papers I will definitely only skim. Link in the next post 👇",
  "台北今天終於放晴了，騎車去河濱公園繞了一圈，風超舒服 🚲",
  "Just learned that the pelican's pouch can hold three times more than its stomach. Nature is wild.",
  "Anyone else notice how every “quick sync” turns into a 45 minute meeting with six people who don't need to be there?",
  "New blog post: what I learned from rewriting a 10-year-old CLI in Rust. Spoiler: the borrow checker was right, again. https://example.com/rewrite-in-rust",
  "Good morning. Coffee, window open, a very small cat sleeping on my keyboard. Productivity: pending.",
  "Hot take: dark mode is not a feature, it's a respect-your-users baseline. #design #a11y",
  "The thing nobody tells you about leading a team: most of the job is removing blockers quietly, and the best outcome is that nobody notices.",
  "Today's sourdough: 78% hydration, 14 hour cold ferment, and the ear finally opened up. I'm insufferable now.",
  "Breaking: the city council has approved the new protected bike lane network, 42 km over the next three years. Full story in the thread.",
  "I keep three browser windows named “reading”, “work” and “do not touch”. Only one of those names is honest.",
  "Pairing with @dweiss.dev on the sync engine this afternoon. Found a race that only reproduces on Tuesdays. Of course it does.",
  "A reminder that a typeface is a tool before it is a mood. Choose the one that gets out of the reader's way. #typography",
  "Finally finished the first draft. 112,000 words. It's terrible and I love it and now the real work begins.",
  "tiny game dev update: the pause menu now has a pause menu.",
  "short",
  "Why is the hardest part of every migration the part where you discover the thing that “nobody uses” is used by everyone?",
  "New firmware flashed, scope shows clean edges at last. Eight hours of debugging for a 4.7k pull-up that was 47k. Always check the resistor colour bands.",
  "Mapped 3,200 square km of seafloor this month. The ocean is still mostly a mystery — we know the surface of Mars better than our own deep sea.",
  "Hello Bluesky! Moving over from the old place. Please be gentle with the follow-back backlog 😅",
  "Sunday walk, found this fence covered in moss. Ten out of ten, would photograph again.",
  "If your design system needs a 40-page document to explain the button, the button is the problem.",
  "Thread: five small things that made my terminal setup 10x nicer (no, not the prompt theme). 1/5",
];
const QUOTES = [
  "We tried the other way for a year. The numbers were really not close.",
  "This is the best explanation of consensus protocols I've read, and it has cat pictures.",
  "Governments, please take note.",
  "ok but why is this so accurate",
];
const EXTERNALS: [string, string, string][] = [
  ["How we cut our build times by 90%", "A walk through the caching, sharding and one embarrassing config mistake behind our CI speed-up.", "engineering.example.com"],
  ["The octopus genome keeps surprising us", "New sequencing work shows extensive RNA editing in the nervous system of cephalopods.", "sciencedaily.example"],
  ["Protected bike lanes approved citywide", "The council voted 9–2 to fund 42 km of separated lanes over three years.", "dailybrief.news"],
];
const REPLIES = [
  "This. So much this.",
  "Counterpoint: sometimes a command is exactly what the author needs, especially in a hurry.",
  "Saving this for the next retro, thank you 🙏",
  "Do you have the numbers for the warm-cache case too? Curious how much of the gain is the cold path.",
  "lol I felt that in my soul",
  "Congrats! That's a huge milestone.",
  "Source? Not doubting you, I'd like to read more.",
  "Same here — tried it last week and had the exact same experience.",
  "Great thread. One thing to add: the migration tooling matters as much as the target design.",
  "Ha, ours is called “reading”, “reading 2” and “reading (old)”.",
];

export interface Img { src: ImageAsset | string; ratio: number; alt: string }
export type Embed =
  | { k: "images"; images: Img[] }
  | { k: "external"; title: string; desc: string; host: string; thumb: ImageAsset }
  | { k: "quote"; post: Post }
  | { k: "video"; src: string; name: string };

export interface Post {
  key: string; // "<column>:<n>" or "reply:<key>:<i>"
  author: Author;
  text: string;
  ago: string;
  replies: number;
  reposts: number;
  likes: number;
  quotes: number;
  embed?: Embed;
  repostedBy?: Author;
  replyTo?: Author;
  liked: boolean;
}
export interface Notif {
  key: string;
  reason: "like" | "repost" | "follow" | "reply" | "mention";
  authors: Author[];
  ago: string;
  unread: boolean;
  post?: Post; // the subject (like/repost) or the reply itself
}
export type Item = { kind: "post"; post: Post } | { kind: "notif"; notif: Notif };

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

function ago(n: number, r: () => number) {
  const mins = Math.floor(n * 7 + r() * 6) + 1;
  if (mins < 60) return `${mins}m`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
}

export type ColumnType = "home" | "notifications" | "feed" | "list" | "search" | "profile";

/** Media odds differ per column: a photo feed shows more pictures. */
const MEDIA: Record<ColumnType, number> = { home: 0.3, notifications: 0.3, feed: 0.5, list: 0.25, search: 0.2, profile: 0.3 };

function makePost(colKey: string, n: number, type: ColumnType, only?: Author): Post {
  const r = rng(`${colKey}:${n}`);
  const author = only ?? AUTHORS[Math.floor(r() * AUTHORS.length)];
  const text = pick(r, TEXTS);
  let embed: Embed | undefined;
  const roll = r();
  const media = MEDIA[type];
  if (roll < media * 0.55) {
    const count = r() < 0.55 ? 1 : r() < 0.6 ? 2 : r() < 0.5 ? 3 : 4;
    const start = Math.floor(r() * pictures.length);
    embed = { k: "images", images: Array.from({ length: count }, (_, i) => ({ ...pictures[(start + i) % pictures.length], alt: "A fake picture" })) };
  } else if (roll < media * 0.55 + 0.1) {
    const [title, desc, host] = pick(r, EXTERNALS);
    embed = { k: "external", title, desc, host, thumb: cards[Math.floor(r() * cards.length)] };
  } else if (roll < media * 0.55 + 0.2) {
    const qa = AUTHORS[Math.floor(r() * AUTHORS.length)];
    embed = {
      k: "quote",
      post: {
        key: `${colKey}:${n}:q`, author: qa, text: pick(r, TEXTS), ago: `${Math.floor(r() * 20) + 1}h`, replies: 0, reposts: 0, likes: 0, quotes: 0, liked: false,
      },
    };
  }
  const reposted = r() < 0.15;
  const popular = r() < 0.18 ? 12 : 1;
  return {
    key: `${colKey}:${n}`,
    author,
    text: r() < 0.5 && embed?.k === "quote" ? pick(r, QUOTES) : text,
    ago: ago(n, r),
    replies: Math.floor(r() * 14 * popular),
    reposts: Math.floor(r() * 30 * popular),
    likes: Math.floor(r() * 180 * popular),
    quotes: Math.floor(r() * 6),
    embed,
    repostedBy: reposted ? AUTHORS[Math.floor(r() * AUTHORS.length)] : undefined,
    replyTo: r() < 0.14 ? AUTHORS[Math.floor(r() * AUTHORS.length)] : undefined,
    liked: r() < 0.08,
  };
}

function makeNotif(colKey: string, n: number): Notif {
  const r = rng(`${colKey}:${n}`);
  const roll = r();
  const reason = roll < 0.35 ? "like" : roll < 0.55 ? "repost" : roll < 0.7 ? "follow" : roll < 0.9 ? "reply" : "mention";
  const count = reason === "reply" || reason === "mention" ? 1 : 1 + Math.floor(r() * r() * 9);
  const first = Math.floor(r() * AUTHORS.length);
  const authors = Array.from({ length: Math.min(count, AUTHORS.length) }, (_, i) => AUTHORS[(first + i * 5) % AUTHORS.length]);
  const post = reason === "follow" ? undefined : makePost(`${colKey}:s`, n, "home", reason === "reply" || reason === "mention" ? authors[0] : ME);
  return { key: `${colKey}:${n}`, reason, authors, ago: ago(n, r), unread: n < 4, post };
}

export function itemOf(colKey: string, type: ColumnType, n: number, profile?: Author): Item {
  if (type === "notifications") return { kind: "notif", notif: makeNotif(colKey, n) };
  return { kind: "post", post: makePost(colKey, n, type, type === "profile" ? profile : undefined) };
}
export function itemsOf(colKey: string, type: ColumnType, profile?: Author, count = 200): Item[] {
  return Array.from({ length: count }, (_, n) => itemOf(colKey, type, n, profile));
}

/** A post by its key. Keys are `<column>:<n>` (columns register their type) or `reply:…`. */
const columnTypes = new Map<string, { type: ColumnType; profile?: Author }>();
registerColumn("c-following", "home");
registerColumn("c-discover", "feed");
registerColumn("c-science", "feed");
registerColumn("c-notifications", "notifications");
for (let n = 0; n < 12; n++) registerColumn(`c-profile-${n}`, "profile", AUTHORS[n]);

export function registerColumn(id: string, type: ColumnType, profile?: Author) {
  columnTypes.set(id, { type, profile });
}
export function postByKey(key: string): Post {
  if (key.startsWith("reply:")) {
    const [, parent, i] = key.split(":");
    return repliesOf(parent)[Number(i)] ?? postByKey(parent);
  }
  const [col, n] = key.split(":");
  const meta = columnTypes.get(col) ?? { type: "home" as ColumnType };
  const item = itemOf(col, meta.type, Number(n), meta.profile);
  if (item.kind === "post") return item.post;
  return item.notif.post ?? makePost(col, Number(n), "home");
}
export function repliesOf(postKey: string): Post[] {
  const r = rng(`replies:${postKey}`);
  const n = 5 + Math.floor(r() * 7);
  return Array.from({ length: n }, (_, i) => {
    const rr = rng(`reply:${postKey}:${i}`);
    return {
      key: `reply:${postKey}:${i}`,
      author: AUTHORS[Math.floor(rr() * AUTHORS.length)],
      text: pick(rr, REPLIES),
      ago: `${Math.floor(rr() * 50) + 2}m`,
      replies: Math.floor(rr() * 3),
      reposts: Math.floor(rr() * 2),
      likes: Math.floor(rr() * 40),
      quotes: 0,
      liked: false,
    };
  });
}
export function timestampOf(post: Post) {
  return "10:42 AM · Dec 10, 2026";
}

export function compact(n: number) {
  if (!n) return "";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
