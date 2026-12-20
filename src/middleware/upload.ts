import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { env } from "../config/env";
import { ApiError } from "../lib/api";

// Local fallback directory when IMGBB_API_KEY is not configured.
export const UPLOAD_DIR = process.env.VERCEL
  ? path.join("/tmp", "uploads")
  : path.resolve(process.cwd(), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      return cb(ApiError.badRequest("Only image files are allowed (jpg, png, webp, gif, avif)"));
    }
    cb(null, true);
  },
});

export type StoredImage = {
  url: string;
  filename: string;
  size: number;
};

/**
 * Persists an uploaded image to ImgBB when IMGBB_API_KEY is configured,
 * otherwise writes it to UPLOAD_DIR and serves it from /uploads.
 */
export async function storeUploadedFile(file: Express.Multer.File): Promise<StoredImage> {
  const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
  const filename = `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;

  if (env.IMGBB_API_KEY) {
    const body = new URLSearchParams({
      image: file.buffer.toString("base64"),
      name: filename.replace(/\.[^.]+$/, ""),
    });

    const resp = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );

    const json = (await resp.json().catch(() => null)) as
      | { success?: boolean; data?: { url?: string; display_url?: string }; error?: { message?: string } }
      | null;

    const url = json?.data?.url || json?.data?.display_url;
    if (!resp.ok || !json?.success || !url) {
      throw new ApiError(
        502,
        json?.error?.message || "Image upload to ImgBB failed. Please try again."
      );
    }

    return { url, filename, size: file.size };
  }

  await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), file.buffer);
  return {
    url: `${env.SERVER_URL}/uploads/${filename}`,
    filename,
    size: file.size,
  };
}
