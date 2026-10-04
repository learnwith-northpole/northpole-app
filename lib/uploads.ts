"use client";

import { createClient } from "./supabase/browser";

// Images attached to thread questions. They're resized in the browser before
// upload: smaller files are faster, use less of the 1 GB free storage, and a
// vision request costs the same tokens per image whatever its size.

const BUCKET = "thread-images";
const MAX_SIDE = 1600;
export const MAX_ATTACHMENTS = 3;

async function prepare(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error(`"${file.name}" isn't an image.`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`Couldn't read "${file.name}". Try a JPEG or PNG.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs would otherwise turn black as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process the image."))), "image/jpeg", 0.85),
  );
}

/** Uploads into the user's own folder (storage RLS enforces it) and returns the storage path. */
export async function uploadImage(file: File): Promise<string> {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Sign in to attach images.");
  const blob = await prepare(file);
  const path = `${data.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

const cache = new Map<string, { url: string; expires: number }>();

/** Short-lived signed URLs for private images, cached until shortly before they expire. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now();
  const missing = paths.filter((p) => (cache.get(p)?.expires ?? 0) < now + 60_000);
  if (missing.length) {
    const { data, error } = await createClient().storage.from(BUCKET).createSignedUrls(missing, 3600);
    if (error) throw new Error(error.message);
    for (const d of data ?? []) if (d.path && d.signedUrl) cache.set(d.path, { url: d.signedUrl, expires: now + 3600_000 });
  }
  return Object.fromEntries(paths.flatMap((p) => (cache.has(p) ? [[p, cache.get(p)!.url]] : [])));
}
