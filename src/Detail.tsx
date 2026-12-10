// The deck's detail window: posts, profiles and other pages opened from a column, on one stack with Back and Close.
// Hosts that cannot open windows show the same content docked at the right of the main window.
import { keymap, platform, View } from "nsh";
import { NavPage, NavStack } from "nsh/base";
import { Window } from "nsh/desktop";
import { PageActive } from "./Feed";
import { RouteView, titleOf } from "./Routes";
import { closeDetail, detailOpen, detailStack, type Route } from "./state";
import { Header } from "./ui";

const DETAIL = "detail";

function DetailContent() {
  const back = () => (detailStack.routes().length > 1 ? detailStack.pop() : closeDetail());
  keymap.bind(
    {
      escape: () => closeDetail(),
      "mod+w": () => closeDetail(),
      backspace: () => back(),
      "alt+left": () => back(),
      ...(platform.os === "macos" ? { "mod+[": () => back() } : {}),
    },
    { when: "notEditing", scope: "window" },
  );
  return (
    <View class="flex-1 bg-background" testID="detail">
      <NavStack state={detailStack} class="flex-1">
        {(route: Route, index) => (
          <NavPage
            title={titleOf(route)}
            header={<Header title={titleOf(route)} onBack={back} />}
            class="flex-1 bg-background"
          >
            <PageActive.Provider value={() => detailStack.routes().length - 1 === index()}>
              {route.name === "root" ? null : <RouteView route={route} />}
            </PageActive.Provider>
          </NavPage>
        )}
      </NavStack>
    </View>
  );
}

/** Rendered in the main window: opens the detail window while there is a page to show, or docks it when it can't. */
export function DetailHost() {
  let docked = false;
  try {
    // Throws off the desktops and where the capabilities don't grant windows.
    Window.get(DETAIL);
  } catch {
    docked = true;
  }
  if (docked) {
    return (
      <If when={detailOpen()}>
        <View class="h-full w-[520px] border-l border-border bg-background" testID="detail-panel">
          <DetailContent />
        </View>
      </If>
    );
  }
  return (
    <Window
      id={DETAIL}
      open={detailOpen()}
      title="Bluesky"
      defaultSize={{ width: 560, height: 780 }}
      minSize={{ width: 420, height: 480 }}
      defaultPosition="parentCenter"
      restoreBounds
      onOpenChange={(e) => !e.open && closeDetail()}
    >
      <DetailContent />
    </Window>
  );
}
