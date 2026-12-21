/**
 * Shrink a photo in the browser before it is uploaded: at most `maxSide`
 * pixels on its longer side, saved as JPEG. Phone photos are often 3–6 MB,
 * more than Vercel accepts in one request (about 4.5 MB); this makes them a
 * few hundred KB.
 *
 * Gives back the file unchanged when it is small already, isn't a photo, the
 * browser can't read it (HEIC outside Safari), or anything goes wrong: the
 * server still checks the size.
 */
export async function shrinkPhoto(file: File, maxSide = 1600, quality = 0.85): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic)$/.test(file.type) || file.size <= 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // JPEG has no transparency: put see-through PNG areas on white, not black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}
