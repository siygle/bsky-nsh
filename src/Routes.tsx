// The pages a route opens, shared by the tabs' stacks and the deck's detail window.
import { EditProfile } from "./screens/EditProfile";
import { FeedPage, Feeds } from "./screens/Feeds";
import { Languages } from "./screens/Languages";
import { ListPage } from "./screens/Lists";
import { People, PEOPLE_TITLES, Quotes, Saved } from "./screens/People";
import { FollowingFeedPrefs, MutedWords, ThreadPrefs } from "./screens/Preferences";
import { Profile } from "./screens/Profile";
import { Search } from "./screens/Search";
import { Settings } from "./screens/Settings";
import { Thread } from "./screens/Thread";
import type { Route } from "./state";

/** A page's title; `root` is the tab's own and comes from the tab. */
export function titleOf(r: Route): string {
  switch (r.name) {
    case "root":
      return "";
    case "profile":
      return "Profile";
    case "thread":
      return "Post";
    case "search":
      return r.q;
    case "settings":
      return "Settings";
    case "people":
      return PEOPLE_TITLES[r.kind];
    case "quotes":
      return "Quotes";
    case "saved":
      return "Saved posts";
    case "editProfile":
      return "Edit profile";
    case "feedPrefs":
      return "Following feed";
    case "threadPrefs":
      return "Threads";
    case "languages":
      return "Languages";
    case "mutedWords":
      return "Muted words & tags";
    case "list":
      return "List";
    case "feed":
      return "Feed";
    case "feeds":
      return "Feeds";
  }
}

/** The page of any route but `root`. */
export function RouteView(props: { route: Exclude<Route, { name: "root" }> }) {
  const r = props.route;
  switch (r.name) {
    case "profile":
      return <Profile actor={r.actor} />;
    case "thread":
      return <Thread uri={r.uri} />;
    case "search":
      return <Search initialQuery={r.q} />;
    case "people":
      return <People kind={r.kind} subject={r.subject} />;
    case "quotes":
      return <Quotes uri={r.uri} />;
    case "saved":
      return <Saved />;
    case "editProfile":
      return <EditProfile displayName={r.displayName} description={r.description} />;
    case "feedPrefs":
      return <FollowingFeedPrefs />;
    case "threadPrefs":
      return <ThreadPrefs />;
    case "languages":
      return <Languages />;
    case "mutedWords":
      return <MutedWords />;
    case "list":
      return <ListPage uri={r.uri} />;
    case "feed":
      return <FeedPage uri={r.uri} />;
    case "feeds":
      return <Feeds />;
    case "settings":
      return <Settings />;
  }
}
