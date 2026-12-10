// Media for the composer: what a picked, pasted or dropped file is (image / video / unsupported) and how to get bytes for a `file:` URL.
import { Image, Picker, type ImageAsset } from "nsh";
import { readFile } from "fs/promises";

export type MediaKind = "image" | "video" | "other";

const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "avif"];
const VIDEO_EXT = ["mp4", "mov", "m4v", "webm"];

export function extOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name.split(/[?#]/)[0]);
  return m ? m[1].toLowerCase() : "";
}

export function kindOf(type: string, name: string): MediaKind {
  const t = type.toLowerCase();
  if (t.startsWith("image/")) return "image";
  if (t.startsWith("video/")) return "video";
  const ext = extOf(name);
  if (IMAGE_EXT.includes(ext)) return "image";
  if (VIDEO_EXT.includes(ext)) return "video";
  return "other";
}

export function mimeOf(name: string) {
  const ext = extOf(name);
  if (IMAGE_EXT.includes(ext)) return ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  if (VIDEO_EXT.includes(ext)) return ext === "mov" ? "video/quicktime" : `video/${ext}`;
  return "application/octet-stream";
}

export function nameOfUri(uri: string) {
  const path = uri.replace(/^file:\/\//, "");
  try {
    return decodeURIComponent(path.split("/").pop() ?? path);
  } catch {
    return path.split("/").pop() ?? path;
  }
}

/** Bytes of a local `file:` URL. `fetch` refuses the `file:` scheme; `fs/promises` reads it when the app's `fs.read` capability allows the path. */
export async function readUri(uri: string): Promise<Blob> {
  const path = decodeURIComponent(uri.replace(/^file:\/\//, ""));
  const bytes = await readFile(path);
  return new Blob([bytes as BlobPart], { type: mimeOf(path) });
}

export async function ratioOf(src: string): Promise<number> {
  try {
    const s = await Image.getSize(src);
    return s.height > 0 ? s.width / s.height : 1.5;
  } catch {
    return 1.5;
  }
}

export const MEDIA_FILTERS = [
  { name: "Images and videos", extensions: [...IMAGE_EXT, ...VIDEO_EXT] },
  { name: "Images", extensions: IMAGE_EXT },
  { name: "Videos", extensions: VIDEO_EXT },
];

export type { ImageAsset };
