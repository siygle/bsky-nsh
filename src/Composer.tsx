// The post composer, a native dialog (a sheet on phones). Images come in by paste: image data (a screenshot, an
// image copied in an app) or image files copied in a file manager.
import { Image, keymap, platform, signal, Text, View, type PasteEvent } from "nsh";
import { Dialog, Input } from "nsh/base";
import * as api from "./api";
import { composer, postedAt, showToast } from "./state";
import { Avatar, displayName, Icon, Kbd, PrimaryButton } from "./ui";
import { isMaterial, isOmarchy, pressCls, ripple } from "./look";
import { imageType, MAX_IMAGES, nameOfUri, readUri, toAttachment, type Attachment } from "./media";
import type * as T from "./types";

const MAX = 300;

/** Graphemes, as the 300 limit counts them. */
export function graphemes(s: string) {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: "grapheme" }).segment(s)].length : [...s].length;
}

function replyRefs(p: T.PostView) {
  const parent = { uri: p.uri, cid: p.cid };
  return { root: p.record.reply?.root ?? parent, parent };
}

export function Composer() {
  const text = signal("");
  const images = signal<Attachment[]>([]);
  const error = signal<string | null>(null);
  const busy = signal(false);
  const len = () => graphemes(text());
  const over = () => len() > MAX;
  const empty = () => !text().trim() && !images().length;
  const close = () => {
    composer.set(null);
    text.set("");
    for (const i of images()) URL.revokeObjectURL(i.src);
    images.set([]);
    error.set(null);
  };

  /** Pasted images (data, or files copied in a file manager) are attached, up to 4; pasted text goes in the field. */
  const onPaste = async (e: PasteEvent) => {
    const incoming: { name: string; type: string | null; read: () => Promise<Uint8Array> }[] = [
      ...e.files.map((f) => ({ name: f.name, type: imageType(f.type, f.name), read: async () => new Uint8Array(await f.arrayBuffer()) })),
      ...e.uris.map((u) => ({ name: nameOfUri(u), type: imageType("", nameOfUri(u)), read: () => readUri(u) })),
    ];
    if (!incoming.length && !e.tooLarge.length) return;
    // Pastes can overlap (a large image takes a moment to shrink): each one only adds its own problems.
    error.set(null);
    const problems: string[] = [];
    if (e.tooLarge.length) problems.push(`${e.tooLarge.map((f) => f.name).join(", ")}: too large to paste`);
    for (const f of incoming) {
      if (!f.type) {
        problems.push(`${f.name}: only images can be attached`);
        continue;
      }
      if (images().length >= MAX_IMAGES) {
        problems.push(`Up to ${MAX_IMAGES} images per post`);
        break;
      }
      try {
        const a = await toAttachment(await f.read(), f.type);
        if (images().length >= MAX_IMAGES) {
          URL.revokeObjectURL(a.src);
          problems.push(`Up to ${MAX_IMAGES} images per post`);
          break;
        }
        images.update((l) => [...l, a]);
      } catch (err) {
        problems.push(`${f.name}: ${(err as Error).message}`);
      }
    }
    if (problems.length) error.set([...new Set(problems)].join(" · "));
  };

  const removeImage = (id: number) => {
    const gone = images().find((i) => i.id === id);
    if (gone) URL.revokeObjectURL(gone.src);
    images.update((l) => l.filter((i) => i.id !== id));
  };

  const publish = async () => {
    const c = composer();
    if (!c || empty() || over() || busy()) return;
    busy.set(true);
    try {
      await api.post(
        text().trim(),
        c.replyTo ? replyRefs(c.replyTo) : undefined,
        c.quote ? { uri: c.quote.uri, cid: c.quote.cid } : undefined,
        images(),
      );
      close();
      postedAt.set(Date.now());
      showToast(c.replyTo ? "Reply sent" : "Post published");
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      busy.set(false);
    }
  };

  // Desktops: Ctrl+Enter posts, as in the official web app.
  keymap.bind("mod+enter", () => composer() && publish(), { when: "always" });

  return (
    <Dialog
      open={!!composer()}
      onOpenChange={(e) => !e.open && close()}
      presentation={isMaterial() ? "fullScreen" : "pageSheet"}
      animation={isOmarchy() ? "fade" : "slide"}
      backdropClass={isOmarchy() ? "bg-background/50" : "bg-black/40"}
      class={
        isMaterial()
          ? "h-full w-full bg-background"
          : isOmarchy()
            ? "m-auto w-full max-w-[600px] rounded-(--radius) border-2 border-primary bg-background"
            : "m-auto h-full max-h-[640px] w-full max-w-[600px] bg-background md:h-auto md:rounded-2xl"
      }
      accessibilityLabel="New post"
      testID="composer"
    >
      <View
        classList={{ "border-b border-border": !isMaterial() }}
        class="flex-row items-center justify-between px-3 pb-2 pt-[calc(env(safe-area-inset-top)+8px)]"
      >
        <If
          when={isMaterial()}
          else={
            <View role="button" accessibilityLabel="Cancel" onPress={close} class={`flex-row items-center gap-2 rounded-(--radius-pill) px-3 py-2 ${pressCls("control")}`}>
              <Text classList={{ "text-primary text-base": !isOmarchy(), "text-muted-foreground text-sm": isOmarchy() }}>Cancel</Text>
              <If when={isOmarchy()}>
                <Kbd keys="Esc" />
              </If>
            </View>
          }
        >
          {/* Material: a close icon at the start of a full-screen dialog's top bar. */}
          <View role="button" accessibilityLabel="Cancel" onPress={close} android={ripple(true)} class="h-12 w-12 items-center justify-center">
            <Icon name="close" size={22} />
          </View>
        </If>
        <PrimaryButton
          small
          label={composer()?.replyTo ? "Reply" : "Post"}
          hint="Ctrl+Enter"
          disabled={busy() || empty() || over()}
          onPress={publish}
        />
      </View>
      <If when={composer()?.replyTo}>
        {(p) => (
          <View class="flex-row gap-3 border-b border-border p-4">
            <Avatar src={p().author.avatar} size={32} />
            <View class="flex-1">
              <Text class="text-sm font-bold text-foreground">{displayName(p().author)}</Text>
              <Text class="line-clamp-4 text-sm text-foreground">
                {p().record.text}
              </Text>
            </View>
          </View>
        )}
      </If>
      <Input
        multiline
        autoFocus
        testID="composer-input"
        classList={{ "flex-1": !isOmarchy(), "h-[220px]": isOmarchy() }}
        class="min-h-[160px] p-4 text-lg text-foreground placeholder:text-muted-foreground"
        placeholder={composer()?.replyTo ? "Write your reply" : "What's up?"}
        value={text()}
        onChange={({ value }) => text.set(value)}
        onPaste={(e) => void onPaste(e)}
      />
      <If when={images().length}>
        <View class="flex-row flex-wrap gap-2 px-4 pb-3" testID="composer-images">
          <Each of={images()} key={(i) => i.id}>
            {(i) => (
              <View class="h-24 w-24 overflow-hidden rounded-(--radius-card) bg-muted">
                <Image src={i().src} style={{ width: 96, height: 96, objectFit: "cover" }} />
                <View
                  role="button"
                  accessibilityLabel="Remove image"
                  onPress={() => removeImage(i().id)}
                  class="absolute right-1 top-1 h-6 w-6 items-center justify-center rounded-full bg-black/60"
                >
                  <Icon name="close" size={14} color="#ffffff" />
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={composer()?.quote}>
        {(q) => (
          <View class="mx-4 mb-3 rounded-(--radius-card) border border-border p-3">
            <Text class="text-sm font-bold text-foreground">{displayName(q().author)}</Text>
            <Text class="line-clamp-3 text-sm text-foreground">
              {q().record.text}
            </Text>
          </View>
        )}
      </If>
      <If when={error()}>
        <Text class="px-4 pb-2 text-sm text-destructive" testID="composer-error">
          {error()}
        </Text>
      </If>
      <View class="flex-row items-center justify-between gap-3 border-t border-border px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5">
        <Text class="text-xs text-muted-foreground">
          {platform.desktop ? `${platform.os === "macos" ? "⌘V" : "Ctrl+V"} pastes images (up to ${MAX_IMAGES})` : ""}
        </Text>
        <Text classList={{ "text-destructive": over(), "text-muted-foreground": !over() }} class="text-sm">
          {MAX - len()}
        </Text>
      </View>
    </Dialog>
  );
}
