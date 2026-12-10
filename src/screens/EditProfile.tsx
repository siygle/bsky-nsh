// Edit the display name and bio (avatar and banner wait for image upload).
import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import * as api from "../api";
import { graphemes } from "../Composer";
import { fieldCls } from "../look";
import { pop, profileSavedAt, showToast } from "../state";
import { PrimaryButton } from "../ui";

const NAME_MAX = 64;
const BIO_MAX = 256;

export function EditProfile(props: { displayName: string; description: string }) {
  const name = signal(props.displayName);
  const bio = signal(props.description);
  const busy = signal(false);
  const over = () => graphemes(name()) > NAME_MAX || graphemes(bio()) > BIO_MAX;

  const save = async () => {
    if (over()) return;
    busy.set(true);
    try {
      await api.updateProfile({ displayName: name().trim(), description: bio().trim() });
      profileSavedAt.set(Date.now());
      showToast("Profile updated");
      pop();
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      busy.set(false);
    }
  };

  return (
    <View class="flex-1 gap-4 bg-background p-4">
      <View class="gap-1">
        <Text class="text-sm font-semibold text-muted-foreground">Display name</Text>
        <Input class={fieldCls()} placeholder="e.g. Alice Lastname" value={name()} onChange={({ value }) => name.set(value)} testID="display-name" />
        <Text classList={{ "text-destructive": graphemes(name()) > NAME_MAX }} class="text-xs text-muted-foreground">
          {graphemes(name())}/{NAME_MAX}
        </Text>
      </View>
      <View class="gap-1">
        <Text class="text-sm font-semibold text-muted-foreground">Description</Text>
        <Input
          multiline
          class={`${fieldCls()} h-32 py-2`}
          placeholder="Tell us a bit about yourself"
          value={bio()}
          onChange={({ value }) => bio.set(value)}
          testID="description"
        />
        <Text classList={{ "text-destructive": graphemes(bio()) > BIO_MAX }} class="text-xs text-muted-foreground">
          {graphemes(bio())}/{BIO_MAX}
        </Text>
      </View>
      <PrimaryButton label={busy() ? "Saving…" : "Save changes"} disabled={busy() || over()} onPress={save} />
    </View>
  );
}
