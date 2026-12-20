import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { storeUploadedFile, upload } from "../middleware/upload";
import { asyncHandler, ok, ApiError } from "../lib/api";

export const uploadRouter = Router();

/**
 * POST /api/uploads - authenticated image upload (listing images, profile photos,
 * seller application documents). Uploads to ImgBB when IMGBB_API_KEY is set,
 * otherwise stores locally in /uploads.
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
    const stored = await storeUploadedFile(req.file);
    ok(res, stored, 201);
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
    const stored = await Promise.all(files.map(storeUploadedFile));
    ok(res, stored, 201);
  })
);
