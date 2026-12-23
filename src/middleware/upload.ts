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
const IMGBB_TIMEOUT_MS = 15_000;
const isProductionEnv = () => env.NODE_ENV === "production" || Boolean(process.env.VERCEL);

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

function assertValidImageUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ApiError(502, "Image upload returned an invalid URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiError(502, "Image upload returned an unsupported URL protocol.");
  }
  return parsed.toString();
}

async function uploadToImgBB(
  file: Express.Multer.File,
  filename: string,
  apiKey: string
): Promise<string> {
  const form = new FormData();
  form.append("key", apiKey);
  form.append("image", file.buffer.toString("base64"));
  form.append("name", filename.replace(/\.[^.]+$/, ""));

  let resp: Response;
  try {
    resp = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(IMGBB_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ApiError(
      isTimeout ? 504 : 502,
      isTimeout
        ? "Image upload to ImgBB timed out. Please try again."
        : "Could not reach ImgBB image hosting service."
    );
  }

  const json = (await resp.json().catch(() => null)) as
    | {
        success?: boolean;
        data?: { url?: string; display_url?: string };
        error?: { message?: string; code?: number };
      }
    | null;

  const url = json?.data?.url || json?.data?.display_url;
  if (!resp.ok || !json?.success || !url) {
    const code = json?.error?.code;
    const isKeyError = code === 100 || code === 103 || code === 105;
    const message = isKeyError
      ? "Image hosting service rejected the configured API key."
      : json?.error?.message || "Image upload to ImgBB failed. Please try again.";
    throw new ApiError(502, message, { provider: "imgbb", code });
  }

  return assertValidImageUrl(url);
}

/**
 * Persists an uploaded image to ImgBB when IMGBB_API_KEY is configured.
 * In non-production environments, falls back to local /uploads if ImgBB is
 * unconfigured or unavailable. Production never serves temporary local files.
 */
export async function storeUploadedFile(file: Express.Multer.File): Promise<StoredImage> {
  if (!file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest("Uploaded image file is empty");
  }

  const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
  const filename = `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
  const imgbbKey = env.IMGBB_API_KEY.trim();

  if (imgbbKey) {
    try {
      const url = await uploadToImgBB(file, filename, imgbbKey);
      return { url, filename, size: file.size };
    } catch (err) {
      if (isProductionEnv()) {
        throw err;
      }
      const reason = err instanceof Error ? err.message : "unknown error";
      console.warn(`⚠️  ImgBB upload failed (${reason}); falling back to local /uploads.`);
    }
  } else if (isProductionEnv()) {
    throw new ApiError(503, "Image hosting is not configured for production (IMGBB_API_KEY missing).");
  }

  await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), file.buffer);
  return {
    url: assertValidImageUrl(`${env.SERVER_URL}/uploads/${filename}`),
    filename,
    size: file.size,
  };
}
