// The subset of the app.bsky / com.atproto lexicons this app reads.

export interface StrongRef {
  uri: string;
  cid: string;
}

export interface ProfileView {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
  description?: string;
  viewer?: { following?: string; followedBy?: string; muted?: boolean; blockedBy?: boolean; blocking?: string };
}

export interface ProfileDetailed extends ProfileView {
  banner?: string;
  followersCount?: number;
  followsCount?: number;
  postsCount?: number;
}

export type FacetFeature =
  | { $type: "app.bsky.richtext.facet#mention"; did: string }
  | { $type: "app.bsky.richtext.facet#link"; uri: string }
  | { $type: "app.bsky.richtext.facet#tag"; tag: string };

export interface Facet {
  index: { byteStart: number; byteEnd: number };
  features: FacetFeature[];
}

export interface PostRecord {
  text: string;
  createdAt: string;
  facets?: Facet[];
  reply?: { root: StrongRef; parent: StrongRef };
}

export interface ImageView {
  thumb: string;
  fullsize: string;
  alt: string;
  aspectRatio?: { width: number; height: number };
}

export type EmbedView =
  | { $type: "app.bsky.embed.images#view"; images: ImageView[] }
  | {
      $type: "app.bsky.embed.external#view";
      external: { uri: string; title: string; description: string; thumb?: string };
    }
  | { $type: "app.bsky.embed.record#view"; record: EmbedRecord }
  | { $type: "app.bsky.embed.recordWithMedia#view"; record: { record: EmbedRecord }; media: EmbedView }
  | { $type: "app.bsky.embed.video#view"; thumbnail?: string; playlist: string; alt?: string; aspectRatio?: { width: number; height: number } };

export type EmbedRecord =
  | {
      $type: "app.bsky.embed.record#viewRecord";
      uri: string;
      cid: string;
      author: ProfileView;
      value: PostRecord;
      indexedAt: string;
      embeds?: EmbedView[];
    }
  | { $type: "app.bsky.embed.record#viewNotFound" | "app.bsky.embed.record#viewBlocked" | "app.bsky.embed.record#viewDetached"; uri: string }
  | { $type: string; uri: string; [k: string]: unknown };

export interface PostView {
  uri: string;
  cid: string;
  author: ProfileView;
  record: PostRecord;
  embed?: EmbedView;
  replyCount?: number;
  repostCount?: number;
  likeCount?: number;
  quoteCount?: number;
  indexedAt: string;
  viewer?: { like?: string; repost?: string; replyDisabled?: boolean; bookmarked?: boolean };
}

export interface FeedViewPost {
  post: PostView;
  reply?: { root: PostView | { $type: string }; parent: PostView | { $type: string } };
  reason?: { $type: string; by?: ProfileView };
}

export interface FeedPage {
  feed: FeedViewPost[];
  cursor?: string;
}

export type ThreadNode =
  | { $type: "app.bsky.feed.defs#threadViewPost"; post: PostView; parent?: ThreadNode; replies?: ThreadNode[] }
  | { $type: "app.bsky.feed.defs#notFoundPost" | "app.bsky.feed.defs#blockedPost"; uri: string };

export interface Notification {
  uri: string;
  cid: string;
  author: ProfileView;
  reason: "like" | "repost" | "follow" | "mention" | "reply" | "quote" | "starterpack-joined" | string;
  reasonSubject?: string;
  record: PostRecord & Record<string, unknown>;
  isRead: boolean;
  indexedAt: string;
}

export interface NotificationPage {
  notifications: Notification[];
  cursor?: string;
}

export interface BookmarkView {
  subject: StrongRef;
  createdAt?: string;
  item: PostView | { $type: "app.bsky.feed.defs#notFoundPost" | "app.bsky.feed.defs#blockedPost"; uri: string };
}

/** One of the account's preferences (`app.bsky.actor.getPreferences`): kept whole when written back. */
export type Preference = { $type: string; [k: string]: unknown };

export interface SavedFeed {
  id: string;
  type: "feed" | "list" | "timeline" | string;
  value: string;
  pinned: boolean;
}

/** A list of accounts: a curated list (its members' posts make a feed) or a moderation list. */
export interface ListView {
  uri: string;
  cid: string;
  name: string;
  purpose: "app.bsky.graph.defs#curatelist" | "app.bsky.graph.defs#modlist" | string;
  creator: ProfileView;
  description?: string;
  avatar?: string;
  listItemCount?: number;
}

export interface GeneratorView {
  uri: string;
  cid: string;
  did: string;
  creator: ProfileView;
  displayName: string;
  description?: string;
  avatar?: string;
  likeCount?: number;
  viewer?: { like?: string };
}

/** A blob the PDS stored (`uploadBlob`), as a record refers to it. */
export interface BlobRef {
  $type: "blob";
  ref: { $link: string };
  mimeType: string;
  size: number;
}
