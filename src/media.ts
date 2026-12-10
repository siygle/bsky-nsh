// Images for the composer: what a pasted file is, its bytes, and making it fit Bluesky's 1 MB image limit.
import { Image, OffscreenCanvas } from "nsh";
import { readFile } from "fs/promises";
import type { PostImage } from "./api";

/** The lexicon's limit for one image (`app.bsky.embed.images`). */
export const MAX_IMAGE_BYTES = 1_000_000;
export const MAX_IMAGES = 4;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

/** The image MIME type of a file, from its type or else its name; null when it isn't an image Bluesky takes. */
export function imageType(type: string, name: string): string | null {
  if (Object.values(IMAGE_TYPES).includes(type.toLowerCase())) return type.toLowerCase();
  return IMAGE_TYPES[extOf(name)] ?? null;
}

export function nameOfUri(uri: string) {
  const last = uri.split("/").pop() ?? uri;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** The bytes of a `file:` URL a file manager copied (the app's `fs.read` capability decides which paths). */
export async function readUri(uri: string): Promise<Uint8Array> {
  return readFile(decodeURIComponent(uri.replace(/^file:\/\//, "")));
}

/** An image ready to post, with an object URL to preview it. */
export interface Attachment extends PostImage {
  id: number;
  src: string;
}

let nextId = 0;

/** A `data:` URL of the bytes: the canvas draws from it, while it draws nothing from a `blob:` URL (GPUI host). */
function dataUrl(data: Uint8Array, type: string) {
  let s = "";
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

/** Makes an attachment of image bytes: as they are when they fit in 1 MB, else drawn smaller and re-encoded
 *  (JPEG where the platform encodes it, PNG elsewhere) until they fit. Throws when they can't be made to fit. */
export async function toAttachment(data: Uint8Array, type: string): Promise<Attachment> {
  const src = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const size = await Image.getSize(src).catch(() => null);
  const base = { id: ++nextId, src, alt: "", width: size?.width, height: size?.height };
  if (data.length <= MAX_IMAGE_BYTES) return { ...base, data, type };
  if (!size) throw new Error("That image is over 1 MB and couldn't be read to make it smaller");
  const source = dataUrl(data, type);
  for (const scale of [1, 0.75, 0.5, 0.35, 0.25]) {
    const width = Math.max(1, Math.round(size.width * scale));
    const height = Math.max(1, Math.round(size.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").drawImage(source, 0, 0, width, height);
    let blob: Blob;
    try {
      blob = await canvas.convertToBlob({ type: "image/jpeg", scale: 1 });
    } catch {
      throw new Error("That image is over 1 MB, and this platform can't make it smaller");
    }
    if (blob.size <= MAX_IMAGE_BYTES) {
      const out = new Uint8Array(await blob.arrayBuffer());
      const outType = blob.type || "image/png";
      URL.revokeObjectURL(src);
      return { ...base, src: URL.createObjectURL(new Blob([out as BlobPart], { type: outType })), data: out, type: outType, width, height };
    }
  }
  throw new Error("That image is too large, even made smaller");
}
