import { resource, Scroll, View } from "nsh";
import * as api from "../api";
import { FeedPost, HighlightedPost } from "../Post";
import { loadPreferences, sortReplies, threadSort, type ThreadSort } from "../prefs";
import { postedAt } from "../state";
import { ErrorText, Spinner } from "../ui";
import type * as T from "../types";

type ThreadPost = Extract<T.ThreadNode, { post: T.PostView }>;
const isPost = (n?: T.ThreadNode): n is ThreadPost => !!n && "post" in n;

function ancestors(node: ThreadPost): ThreadPost[] {
  const out: ThreadPost[] = [];
  let at = node.parent;
  while (isPost(at)) {
    out.unshift(at);
    at = at.parent;
  }
  return out;
}

/** Replies, flattened depth-first with indentation, as the official app's tree view. */
function flatten(nodes: T.ThreadNode[] | undefined, depth: number, out: { node: ThreadPost; depth: number }[], sort: ThreadSort) {
  for (const n of sortReplies((nodes ?? []).filter(isPost), sort)) {
    out.push({ node: n, depth });
    flatten(n.replies, depth + 1, out, sort);
  }
  return out;
}

export function Thread(props: { uri: string }) {
  const data = resource(
    () => `${props.uri}|${postedAt()}`,
    async (key) => {
      const [thread] = await Promise.all([api.getPostThread(key.split("|")[0]), loadPreferences().catch(() => [])]);
      return thread;
    },
  );
  const root = () => data()?.thread;
  return (
    <Scroll class="flex-1 bg-background" testID="thread">
      <If when={data.error()}>{() => <ErrorText error={data.error()} onRetry={() => data.refetch()} />}</If>
      <If when={!root() && data.loading()}>
        <Spinner />
      </If>
      <If when={root() && !isPost(root())}>
        <ErrorText error={String(root()?.$type).endsWith("blockedPost") ? "This post is blocked." : "Post not found."} />
      </If>
      <If when={isPost(root()) ? (root() as ThreadPost) : undefined}>
        {(t) => (
          <View>
            <Each of={ancestors(t())} key={(n) => n.post.uri}>
              {(n) => <FeedPost item={{ post: n().post }} />}
            </Each>
            <HighlightedPost post={t().post} />
            <Each of={flatten(t().replies, 0, [], threadSort())} key={(r) => r.node.post.uri}>
              {(r) => (
                <View style={{ paddingLeft: Math.min(r().depth, 4) * 14 }}>
                  <FeedPost item={{ post: r().node.post }} />
                </View>
              )}
            </Each>
            <View class="h-32" />
          </View>
        )}
      </If>
    </Scroll>
  );
}
