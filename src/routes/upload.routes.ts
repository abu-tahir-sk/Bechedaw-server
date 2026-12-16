import { Router } from "express";
import { randomUUID } from "node:crypto";
import { requireAuth } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { env } from "../config/env";

export const uploadRouter = Router();

/**
 * POST /api/uploads - authenticated image upload (listing images, profile photos,
 * seller application documents). Files are stored in /uploads and served statically.
 */
uploadRouter.post(
  "/",
  requireAuth,
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err) return next(err);
      next();
    });
  },
  asyncHandler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest("No image file was provided");
    ok(
      res,
      {
        url: `${env.SERVER_URL}/uploads/${req.file.filename}`,
        filename: req.file.filename,
        size: req.file.size,
      },
      201
    );
  })
);

/** Multiple files (up to 6) for listing galleries. */
uploadRouter.post(
  "/multiple",
  requireAuth,
  (req, res, next) => {
    upload.array("files", 6)(req, res, (err) => {
      if (err) return next(err);
      next();
    });
  },
  asyncHandler(async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw ApiError.badRequest("No image files were provided");
    ok(
      res,
      files.map((f) => ({ url: `${env.SERVER_URL}/uploads/${f.filename}`, filename: f.filename, size: f.size })),
      201
    );
  })
);

export const dummyId = randomUUID;
