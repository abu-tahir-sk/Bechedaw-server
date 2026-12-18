import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { env } from "../config/env";
import { ApiError } from "../lib/api";

// On Vercel the function filesystem is read-only except /tmp, so uploads go
// there in production (they persist for the lifetime of the function instance).
// Locally they are stored in ./uploads and served by express.static.
export const UPLOAD_DIR = process.env.VERCEL
  ? path.join("/tmp", "uploads")
  : path.resolve(process.cwd(), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`);
  },
});

const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export const upload = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      return cb(ApiError.badRequest("Only image files are allowed (jpg, png, webp, gif, avif)"));
    }
    cb(null, true);
  },
});
