import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary, type UploadApiOptions, type UploadApiResponse } from "cloudinary";
import { UPLOAD_DIR } from "@/lib/db";
import { FormError } from "@/lib/form";
import type { Expense } from "@/lib/types";

/**
 * Where expense bills (photos and PDFs) live.
 *
 * With Cloudinary keys set (CLOUDINARY_CLOUD_NAME + CLOUDINARY_API_KEY +
 * CLOUDINARY_API_SECRET, or CLOUDINARY_URL), bills go to Cloudinary as
 * "authenticated" files: nobody can open them without a URL this server
 * signs, and the app serves them only to the owner (/expenses/bill/<id>).
 * Photos are shrunk to at most 1600 px and saved as JPEG; PDFs are kept as
 * they are.
 *
 * Without keys they are saved in data/uploads, which suits a computer but
 * not Vercel, where the disk is read-only.
 *
 * A bill's `file` says which: "cloudinary:<image|raw>:<public id>", or a
 * plain file name in data/uploads (older bills, and bills saved without keys).
 */

export type Bill = NonNullable<Expense["bill"]>;

export const MAX_BILL_BYTES = 5 * 1024 * 1024;
export const BILL_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "application/pdf": ".pdf",
};

const PREFIX = "cloudinary:";
const FOLDER = "farm/bills";
type ResourceType = "image" | "raw";

let configured: boolean | undefined;
function cloudinaryReady(): boolean {
  if (configured !== undefined) return configured;
  const { CLOUDINARY_URL, CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key, CLOUDINARY_API_SECRET: api_secret } = process.env;
  if (cloud_name && api_key && api_secret) cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  // The SDK reads CLOUDINARY_URL by itself.
  else if (CLOUDINARY_URL) cloudinary.config({ secure: true });
  configured = Boolean((cloud_name && api_key && api_secret) || CLOUDINARY_URL);
  return configured;
}

/** Check and store an uploaded bill. `name` is unique per upload (expense id, plus a time on replace). */
export async function storeBill(file: File, name: string): Promise<Bill> {
  const ext = BILL_TYPES[file.type];
  if (!ext) throw new FormError("Bills must be a photo (JPG, PNG, WEBP, HEIC) or a PDF.");
  if (file.size > MAX_BILL_BYTES) throw new FormError("Bill file is too large (max 5 MB).");
  const bytes = Buffer.from(await file.arrayBuffer());
  const original = file.name.slice(0, 120);

  if (cloudinaryReady()) {
    const pdf = file.type === "application/pdf";
    const resourceType: ResourceType = pdf ? "raw" : "image";
    const options: UploadApiOptions = {
      resource_type: resourceType,
      type: "authenticated",
      // A raw file keeps its extension in its id; an image gets the format below.
      public_id: `${FOLDER}/${name}${pdf ? ".pdf" : ""}`,
      overwrite: false,
      ...(pdf ? {} : { format: "jpg", transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto:good" }] }),
    };
    let saved: UploadApiResponse;
    try {
      saved = await upload(bytes, options);
    } catch (err) {
      console.error("Cloudinary upload failed:", err);
      // Wrong keys won't fix themselves on a retry: say what to check.
      const code = (err as { http_code?: number } | null)?.http_code;
      if (code === 401 || code === 403) throw new FormError("Cloudinary refused the API keys. Check CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.");
      throw new FormError("Couldn't upload the bill just now. Please try again.");
    }
    return {
      file: `${PREFIX}${resourceType}:${saved.public_id}`,
      name: pdf ? original : original.replace(/\.[^.]*$/, "") + ".jpg",
      type: pdf ? "application/pdf" : "image/jpeg",
    };
  }

  if (process.env.VERCEL) throw new FormError("Bill uploads need Cloudinary on the live site. Add the CLOUDINARY_* keys in Vercel.");
  const stored = `${name}${ext}`;
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, stored), bytes);
  return { file: stored, name: original, type: file.type };
}

/** The bill's bytes, or null if the file is gone (or Cloudinary isn't set up here). */
export async function readBill(bill: Bill): Promise<Uint8Array<ArrayBuffer> | null> {
  const cloud = parse(bill.file);
  if (cloud) {
    if (!cloudinaryReady()) return null;
    const url = cloudinary.url(cloud.publicId, {
      resource_type: cloud.resourceType,
      type: "authenticated",
      sign_url: true,
      secure: true,
      ...(cloud.resourceType === "image" ? { format: "jpg" } : {}),
    });
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  }
  try {
    // basename: the stored name never leaves the uploads folder.
    return new Uint8Array(await readFile(path.join(UPLOAD_DIR, path.basename(bill.file))));
  } catch {
    return null;
  }
}

/** Delete a stored bill. Never throws: a file left behind is not worth failing the save over. */
export async function removeBill(bill: Bill): Promise<void> {
  const cloud = parse(bill.file);
  if (cloud) {
    if (!cloudinaryReady()) return;
    await cloudinary.uploader
      .destroy(cloud.publicId, { resource_type: cloud.resourceType, type: "authenticated", invalidate: true })
      .catch((err: unknown) => console.error("Cloudinary delete failed:", err));
    return;
  }
  await unlink(path.join(UPLOAD_DIR, path.basename(bill.file))).catch(() => {});
}

function parse(file: string): { resourceType: ResourceType; publicId: string } | null {
  if (!file.startsWith(PREFIX)) return null;
  const [resourceType, ...rest] = file.slice(PREFIX.length).split(":");
  if (resourceType !== "image" && resourceType !== "raw") return null;
  return { resourceType, publicId: rest.join(":") };
}

function upload(bytes: Buffer, options: UploadApiOptions): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(options, (err, result) => (err || !result ? reject(err ?? new Error("No upload result")) : resolve(result)))
      .end(bytes);
  });
}
