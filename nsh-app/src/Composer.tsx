// The post composer, a native dialog (a sheet on phones).
import { keymap, signal, Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import * as api from "./api";
import { composer, postedAt, showToast } from "./state";
import { Avatar, displayName, Icon, Kbd, PrimaryButton } from "./ui";
import { isMaterial, isOmarchy, pressCls, ripple } from "./look";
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
  const busy = signal(false);
  const len = () => graphemes(text());
  const over = () => len() > MAX;
  const close = () => {
    composer.set(null);
    text.set("");
  };

  const publish = async () => {
    const c = composer();
    if (!c || !text().trim() || over()) return;
    busy.set(true);
    try {
      await api.post(text().trim(), c.replyTo ? replyRefs(c.replyTo) : undefined, c.quote ? { uri: c.quote.uri, cid: c.quote.cid } : undefined);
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
          disabled={busy() || !text().trim() || over()}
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
      />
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
      <View class="flex-row items-center justify-end border-t border-border px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5">
        <Text classList={{ "text-destructive": over(), "text-muted-foreground": !over() }} class="text-sm">
          {MAX - len()}
        </Text>
      </View>
    </Dialog>
  );
}
