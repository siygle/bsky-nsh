// Deck Spike (phase 0, round 2): the multi-column deck as it could look in bsky-nsh.
import { keymap, mount, View } from "nsh";
import { ComposerDialog, openComposer } from "./src/Composer";
import { composer, deckMode } from "./src/state";
import { Window } from "nsh/desktop";
import { FallbackPanel } from "./src/Detail";
import { Shell } from "./src/Deck";
import { followOmarchy } from "./src/omarchy";

function App() {
  followOmarchy();
  // Deck mode: `n` opens the composer, as in X Pro / TweetDeck.
  keymap.bind("n", () => deckMode() && !composer() && openComposer(), { when: "notEditing" });
  return (
    <View class="flex-1 flex-row bg-background" testID="app">
      <View class="flex-1">
        <Shell />
      </View>
      <FallbackPanel />
      <ComposerDialog />
    </View>
  );
}

mount(() => (
  <Window id="main" title="Deck Spike" defaultSize={{ width: 1280, height: 820 }} minSize={{ width: 480, height: 420 }}>
    <App />
  </Window>
));
