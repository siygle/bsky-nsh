import { Scroll, Text, View } from "nsh";
import { contentLanguages, LANGUAGES, languageName, postLanguage, setPostLanguage, toggleContentLanguage } from "../languages";
import { pressCls, ripple } from "../look";
import { postedAt } from "../state";
import { ToggleRow } from "../ui";

export function Languages() {
  return (
    <Scroll class="flex-1 bg-background" testID="languages">
      <Text class="px-4 pb-1 pt-4 text-base font-bold text-foreground">Post language</Text>
      <Text class="px-4 pb-2 text-sm text-muted-foreground">The language your new posts are tagged with.</Text>
      <Each of={[...LANGUAGES]}>
        {(code) => (
          <View
            role="radio"
            accessibilityLabel={`Post in ${languageName(code())}`}
            accessibilityState={{ checked: postLanguage() === code() }}
            onPress={() => setPostLanguage(code())}
            android={ripple()}
            class={`flex-row items-center border-b border-border px-4 py-3 ${pressCls()}`}
          >
            <Text class="flex-1 text-base text-foreground">{languageName(code())}</Text>
            <If when={postLanguage() === code()}>
              <Text class="text-base font-bold text-primary">✓</Text>
            </If>
          </View>
        )}
      </Each>
      <Text class="px-4 pb-1 pt-6 text-base font-bold text-foreground">Content languages</Text>
      <Text class="px-4 pb-2 text-sm text-muted-foreground">Which languages you'd like to see in custom feeds and Discover.</Text>
      <Each of={[...LANGUAGES]}>
        {(code) => (
          <ToggleRow
            label={languageName(code())}
            checked={contentLanguages().includes(code())}
            onChange={(on) => {
              toggleContentLanguage(code(), on);
              postedAt.set(Date.now()); // feeds load again in the new languages
            }}
          />
        )}
      </Each>
      <View class="h-24" />
    </Scroll>
  );
}
