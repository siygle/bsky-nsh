// The composer, after bsky-nsh's src/Composer.tsx (text field, 300-character counter, reply / quote context, Cancel, Post).
// Added for the deck: image / video attachments (with alt text) and a language picker, as the official Bluesky composer has.
// Media comes from the attach button (system picker), from a paste (Cmd/Ctrl+V: image data or files copied in a file manager)
// and from files dropped on the composer.
// In deck mode it opens in its own pop-up window (the host's windows), or in a dialog of the main window if that fails.
// In the classic shell it is the dialog bsky-nsh uses.
import { cleanup, effect, Image, keymap, Picker, platform, Scroll, signal, Text, token, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import { currentWindow, Window } from "nsh/desktop";
import { ME, type Img, type Post } from "./data";
import { isOmarchy, pressCls } from "./look";
import { kindOf, MEDIA_FILTERS, nameOfUri, ratioOf, readUri } from "./media";
import { composer, composerWindowOpen, deckMode, lastOpen, prependToHome } from "./state";
import { Avatar, Icon } from "./ui";

const MAX = 300;
const MAX_IMAGES = 4;

export function graphemes(s: string) {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: "grapheme" }).segment(s)].length : [...s].length;
}

type Attachment =
  | { id: number; kind: "image"; src: Img["src"]; ratio: number; alt: string }
  | { id: number; kind: "video"; src: string; name: string };
type Incoming = { kind: "image" | "video" | "other"; blob?: Blob; name: string };

const text = signal("");
const media = signal<Attachment[]>([]);
const error = signal<string | null>(null);
const dropping = signal(false);
const language = signal("English");
const LANGS = ["English", "繁體中文", "日本語", "Español"];
let mine = 0;
let nextId = 0;

const images = () => media().filter((m): m is Extract<Attachment, { kind: "image" }> => m.kind === "image");
const video = () => media().find((m): m is Extract<Attachment, { kind: "video" }> => m.kind === "video");
const dirty = () => !!text().trim() || media().length > 0;

function reset() {
  confirming.set(false);
  text.set("");
  media.set([]);
  error.set(null);
  dropping.set(false);
}

function focusMain() {
  try {
    Window.get("main")?.focus();
  } catch {
    /* no windows on this host */
  }
}

function close() {
  const win = Window.get("composer");
  composer.set(null);
  reset();
  if (win) {
    composerWindowOpen.set(false);
    win.close();
  }
  focusMain();
}

const confirming = signal(false);
/** Cancel, Esc, Cmd/Ctrl+W, the window's close button: ask first when there is unsaved text or media.
 * The question is drawn inside the composer itself, so it shows in the composer window, the fallback and the classic dialog alike. */
function requestClose() {
  if (!composer()) return;
  if (!dirty()) return close();
  confirming.set(true);
}
function keepEditing() {
  confirming.set(false);
}

function publish() {
  const c = composer();
  if (!c || (!text().trim() && !media().length) || graphemes(text()) > MAX) return;
  const v = video();
  const post: Post = {
    key: `mine:${++mine}`,
    author: ME,
    text: text().trim(),
    ago: "now",
    replies: 0,
    reposts: 0,
    likes: 0,
    quotes: 0,
    liked: false,
    embed: v ? { k: "video", src: v.src, name: v.name } : images().length ? { k: "images", images: images() } : c.quote ? { k: "quote", post: c.quote } : undefined,
    replyTo: c.replyTo?.author,
  };
  prependToHome(post);
  close();
}

export function openComposer(opts: { replyTo?: Post; quote?: Post } = {}) {
  composer.set(opts);
  reset();
  if (!deckMode()) return; // classic shell: the dialog
  try {
    Window.open(() => <ComposerWindow />, {
      id: "composer",
      title: opts.replyTo ? "Reply" : "New post",
      defaultSize: { width: 600, height: 560 },
      minSize: { width: 420, height: 420 },
      defaultPosition: "parentCenter",
      closeOnEscape: false, // Esc asks to discard when there is something unsaved
      closeOnPress: false, // the window's close button asks too
    });
    composerWindowOpen.set(true);
    lastOpen.set('window "composer"');
  } catch (e) {
    composerWindowOpen.set(false);
    lastOpen.set(`composer dialog (${(e as { code?: string }).code ?? (e as Error).message})`);
  }
}

// ---------------- media ----------------
function flash(message: string) {
  error.set(message);
  setTimeout(() => error() === message && error.set(null), 5000);
}

/** Adds what came in (picker, paste, drop) within Bluesky's limits: up to 4 images, or one video and no images. */
async function addMedia(items: Incoming[]) {
  let skippedUnsupported = 0;
  let skippedLimit = 0;
  let skippedVideoRule = 0;
  let unreadable = 0;
  for (const it of items) {
    if (it.kind === "other") {
      skippedUnsupported++;
      continue;
    }
    if (!it.blob) {
      unreadable++;
      continue;
    }
    if (it.kind === "video") {
      if (media().length > 0) {
        skippedVideoRule++;
        continue;
      }
      media.set([{ id: ++nextId, kind: "video", src: URL.createObjectURL(it.blob), name: it.name }]);
      continue;
    }
    if (video()) {
      skippedVideoRule++;
      continue;
    }
    if (images().length >= MAX_IMAGES) {
      skippedLimit++;
      continue;
    }
    const src = URL.createObjectURL(it.blob);
    media.update((l) => [...l, { id: ++nextId, kind: "image", src, ratio: 1.5, alt: "" }]);
    const id = nextId;
    ratioOf(src).then((ratio) => media.update((l) => l.map((m) => (m.id === id && m.kind === "image" ? { ...m, ratio } : m))));
  }
  const msgs: string[] = [];
  if (skippedUnsupported) msgs.push(`${skippedUnsupported} file${skippedUnsupported > 1 ? "s" : ""} not supported (images and videos only)`);
  if (skippedLimit) msgs.push(`Up to ${MAX_IMAGES} images per post`);
  if (skippedVideoRule) msgs.push("One video, or up to 4 images, but not both");
  if (unreadable) msgs.push("Couldn't read the copied file here. Use the image button to attach it.");
  if (msgs.length) flash(msgs.join(" · "));
}

async function fromUris(uris: string[]): Promise<Incoming[]> {
  const out: Incoming[] = [];
  for (const uri of uris) {
    const name = nameOfUri(uri);
    const kind = kindOf("", name);
    if (kind === "other") {
      out.push({ kind, name });
      continue;
    }
    try {
      out.push({ kind, name, blob: await readUri(uri) });
    } catch {
      out.push({ kind, name });
    }
  }
  return out;
}

/** The attach button: the system's picker. The files come back as `File`s with their bytes, so no path or permission is involved. */
async function pickMedia() {
  try {
    const picked = await Picker.pickFiles({ multiple: true, limit: MAX_IMAGES, filters: MEDIA_FILTERS });
    await addMedia(picked.map((p) => ({ kind: kindOf(p.type, p.name), blob: p.file ?? undefined, name: p.name })));
  } catch (e) {
    flash(`Couldn't open the file picker (${(e as { code?: string }).code ?? (e as Error).message})`);
  }
}

async function onPaste(e: { text: string; files: File[]; uris: string[] }) {
  const items: Incoming[] = e.files.map((f) => ({ kind: kindOf(f.type, f.name), blob: f, name: f.name }));
  items.push(...(await fromUris(e.uris)));
  if (items.length) await addMedia(items);
}

async function onDrop(e: { uris: string[]; files: { file: File | null; name: string; type: string }[] }) {
  dropping.set(false);
  const items: Incoming[] = e.files.filter((f) => f.file).map((f) => ({ kind: kindOf(f.type, f.name), blob: f.file!, name: f.name }));
  items.push(...(await fromUris(e.uris)));
  if (items.length) await addMedia(items);
}

// ---------------- UI ----------------
function ComposerBody() {
  const len = () => graphemes(text());
  const over = () => len() > MAX;
  const reply = () => composer()?.replyTo;
  const quote = () => composer()?.quote;
  const canAttach = () => !video() && images().length < MAX_IMAGES;
  return (
    <View
      class="flex-1 bg-background"
      testID="composer-body"
      onFileDragEnter={() => dropping.set(true)}
      onFileDragLeave={() => dropping.set(false)}
      onFileDrop={(e) => void onDrop(e)}
    >
      <View classList={{ "border-b border-border": !isOmarchy() }} class="flex-row items-center justify-between px-3 py-2">
        <View role="button" accessibilityLabel="Cancel" testID="composer-cancel" onPress={() => void requestClose()} class={`rounded-(--radius-pill) px-3 py-2 ${pressCls("control")}`}>
          <Text classList={{ "text-primary text-base": !isOmarchy(), "text-muted-foreground text-sm": isOmarchy() }}>Cancel</Text>
        </View>
        <View
          role="button"
          accessibilityLabel={reply() ? "Reply" : "Post"}
          testID="composer-post"
          disabled={(!text().trim() && !media().length) || over()}
          onPress={publish}
          class="flex-row items-center rounded-(--radius-pill) bg-primary px-5 py-1.5 hover:bg-primary/90 disabled:opacity-50"
        >
          <Text class="text-sm font-semibold text-primary-foreground">{reply() ? "Reply" : "Post"}</Text>
        </View>
      </View>
      <If when={reply()}>
        {(p) => (
          <View class="flex-row gap-3 border-b border-border p-4">
            <Avatar src={p().author.avatar} size={32} />
            <View class="flex-1">
              <Text class="text-sm font-bold text-foreground">{p().author.name}</Text>
              <Text class="line-clamp-4 text-sm text-foreground">{p().text}</Text>
            </View>
          </View>
        )}
      </If>
      <View class="flex-1 flex-row gap-3 px-4 pt-3">
        <Avatar src={ME.avatar} size={42} />
        <View class="flex-1">
          <Scroll class="flex-1">
          <Input
            multiline
            autoFocus
            testID="composer-input"
            class="min-h-[120px] flex-1 text-lg text-foreground placeholder:text-muted-foreground"
            placeholder={reply() ? "Write your reply" : "What's up?"}
            value={text()}
            onChange={({ value }) => text.set(value)}
            onPaste={(e) => void onPaste(e)}
          />
          <If when={images().length > 0}>
            <View class="flex-row flex-wrap gap-2 pb-2" testID="composer-images">
              <Each of={images()} key={(m) => m.id}>
                {(img) => (
                  <View classList={{ "w-[48%]": images().length > 1, "w-[60%]": images().length === 1 }} class="gap-1">
                    <View class="overflow-hidden rounded-(--radius-card) bg-muted">
                      <Image src={img().src} testID="composer-image-preview" style={{ width: "100%", aspectRatio: Math.max(1, Math.min(1.9, img().ratio)), objectFit: "cover" }} />
                      <View
                        role="button"
                        accessibilityLabel="Remove image"
                        onPress={() => media.update((l) => l.filter((m) => m.id !== img().id))}
                        class="absolute right-1.5 top-1.5 h-6 w-6 items-center justify-center rounded-full bg-black/60"
                      >
                        <Icon name="close" size={12} color="#ffffff" />
                      </View>
                    </View>
                    <Input
                      class="h-8 rounded-lg border border-border px-2 text-sm text-foreground placeholder:text-muted-foreground"
                      placeholder="+ Alt text"
                      value={img().alt}
                      onChange={({ value }) => media.update((l) => l.map((m) => (m.id === img().id && m.kind === "image" ? { ...m, alt: value } : m)))}
                    />
                  </View>
                )}
              </Each>
            </View>
          </If>
          <If when={video()}>
            {(v) => (
              <View class="mb-2 items-center justify-center gap-1 rounded-(--radius-card) bg-black py-8" testID="composer-video">
                <Text class="text-sm font-semibold text-white">▶ Video</Text>
                <Text class="text-xs text-white/70">{v().name}</Text>
                <View role="button" accessibilityLabel="Remove video" onPress={() => media.set([])} class="absolute right-1.5 top-1.5 h-6 w-6 items-center justify-center rounded-full bg-white/20">
                  <Icon name="close" size={12} color="#ffffff" />
                </View>
              </View>
            )}
          </If>
          </Scroll>
          <If when={quote()}>
            {(q) => (
              <View class="mb-3 rounded-(--radius-card) border border-border p-3">
                <Text class="text-sm font-bold text-foreground">{q().author.name}</Text>
                <Text class="line-clamp-3 text-sm text-foreground">{q().text}</Text>
              </View>
            )}
          </If>
        </View>
      </View>
      <If when={confirming()}>
        <View class="absolute inset-0 items-center justify-center bg-black/40" testID="composer-discard">
          <View class="w-[320px] gap-2 rounded-(--radius-card) border border-border bg-background p-4 shadow-lg">
            <Text class="text-base font-bold text-foreground">Discard post?</Text>
            <Text class="text-sm text-muted-foreground">Your post and its media will be lost.</Text>
            <View class="mt-2 flex-row justify-end gap-2">
              <View role="button" accessibilityLabel="Keep editing" onPress={keepEditing} class={`rounded-(--radius-pill) border border-border px-4 py-1.5 ${pressCls("control")}`}>
                <Text class="text-sm font-semibold text-foreground">Keep editing</Text>
              </View>
              <View role="button" accessibilityLabel="Discard" onPress={close} class="rounded-(--radius-pill) bg-destructive px-4 py-1.5">
                <Text class="text-sm font-semibold text-white">Discard</Text>
              </View>
            </View>
          </View>
        </View>
      </If>
      <If when={error()}>
        {(m) => (
          <View class="mx-4 mb-2 rounded-lg bg-destructive/10 px-3 py-2" testID="composer-error">
            <Text class="text-sm text-destructive">{m()}</Text>
          </View>
        )}
      </If>
      <If when={dropping()}>
        <View class="pointer-events-none absolute inset-2 items-center justify-center rounded-(--radius-card) border-2 border-primary bg-primary/10">
          <Text class="text-base font-semibold text-primary">Drop to attach</Text>
        </View>
      </If>
      <View class="flex-row items-center gap-2 border-t border-border px-4 py-2.5">
        <View role="button" accessibilityLabel="Add image or video" testID="composer-image" onPress={() => void pickMedia()} disabled={!canAttach()} class={`rounded-(--radius-pill) p-2 ${pressCls("control")} disabled:opacity-40`}>
          <Icon name="image" size={20} color={String(token("primary"))} />
        </View>
        <View
          role="button"
          accessibilityLabel="Post language"
          testID="composer-language"
          onPress={() => language.set(LANGS[(LANGS.indexOf(language()) + 1) % LANGS.length])}
          class={`flex-row items-center gap-1.5 rounded-(--radius-pill) px-2.5 py-1.5 ${pressCls("control")}`}
        >
          <Icon name="globe" size={18} color={String(token("primary"))} />
          <Text class="text-sm text-primary">{language()}</Text>
        </View>
        <View class="flex-1" />
        <Text class="text-xs text-muted-foreground">{platform.os === "macos" ? "⌘V" : "Ctrl+V"} paste media</Text>
        <Text classList={{ "text-destructive": over(), "text-muted-foreground": !over() }} class="text-sm" testID="composer-counter">
          {MAX - len()}
        </Text>
      </View>
    </View>
  );
}

/** Hotkeys while this composer is on screen: Cmd/Ctrl+Enter posts; Esc and Cmd/Ctrl+W close (asking to discard when unsaved).
 * Bound only while the composer shows, so Esc elsewhere is untouched. */
function useComposerKeys(active: () => boolean) {
  effect(() => {
    if (!active()) return;
    const offs = [
      keymap.bind("mod+enter", () => void publish(), { when: "always" }),
      keymap.bind("escape", () => void requestClose(), { when: "always" }),
      keymap.bind("mod+w", () => void requestClose(), { when: "always" }),
    ];
    cleanup(() => offs.forEach((off) => off()));
  });
}

export function ComposerWindow() {
  useComposerKeys(() => !!composer());
  // The window's own close button: same discard question.
  try {
    currentWindow().on("closePress", () => void requestClose());
  } catch {
    /* ignore */
  }
  return <ComposerBody />;
}

/** The classic shell's composer, and the deck's fallback when no window can open: bsky-nsh's dialog. */
export function ComposerDialog() {
  const open = () => !!composer() && !(deckMode() && composerWindowOpen());
  useComposerKeys(open);
  return (
    <Dialog
      open={open()}
      onCancel={() => composer() && void requestClose()}
      closeOnEscape={false}
      presentation="pageSheet"
      animation={isOmarchy() ? "fade" : "slide"}
      backdropClass={isOmarchy() ? "bg-background/50" : "bg-black/40"}
      class={
        isOmarchy()
          ? "m-auto w-full max-w-[600px] rounded-(--radius) border-2 border-primary bg-background"
          : "m-auto h-full max-h-[640px] w-full max-w-[600px] bg-background md:h-auto md:rounded-2xl"
      }
      accessibilityLabel="New post"
      testID="composer"
    >
      <View class="h-[520px]">
        <ComposerBody />
      </View>
    </Dialog>
  );
}
