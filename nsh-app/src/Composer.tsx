// The post composer, a native dialog (a sheet on phones).
import { signal, Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import * as api from "./api";
import { composer, postedAt, showToast } from "./state";
import { Avatar, displayName, PrimaryButton } from "./ui";
import type * as T from "./types";

const MAX = 300;

/** Graphemes, as the 300 limit counts them. */
function graphemes(s: string) {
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

  return (
    <Dialog
      open={!!composer()}
      onOpenChange={(e) => !e.open && close()}
      presentation="pageSheet"
      backdropClass="bg-black/40"
      class="m-auto h-full max-h-[640px] w-full max-w-[600px] bg-background md:h-auto md:rounded-2xl"
      accessibilityLabel="New post"
      testID="composer"
    >
      <View class="flex-row items-center justify-between border-b border-border px-3 pb-2 pt-[calc(env(safe-area-inset-top)+8px)]">
        <View role="button" onPress={close} class="rounded-full px-3 py-2 active:bg-muted">
          <Text class="text-base text-primary">Cancel</Text>
        </View>
        <PrimaryButton small label={composer()?.replyTo ? "Reply" : "Post"} disabled={busy() || !text().trim() || over()} onPress={publish} />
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
        class="min-h-[160px] flex-1 p-4 text-lg text-foreground placeholder:text-muted-foreground"
        placeholder={composer()?.replyTo ? "Write your reply" : "What's up?"}
        value={text()}
        onChange={({ value }) => text.set(value)}
      />
      <If when={composer()?.quote}>
        {(q) => (
          <View class="mx-4 mb-3 rounded-xl border border-border p-3">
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
