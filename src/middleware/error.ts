import type { Request, Response, NextFunction } from "express";
import { ApiError } from "../lib/api";
import { env } from "../config/env";
import { ZodError } from "zod";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

/* eslint-disable @typescript-eslint/no-unused-vars */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      details: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }

  // Multer file-size error, Mongoose CastError, etc.
  const anyErr = err as { code?: string; name?: string; message?: string };
  if (anyErr?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ success: false, message: `File is larger than ${env.MAX_UPLOAD_MB}MB` });
  }
  if (anyErr?.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid resource ID" });
  }

  console.error("Unhandled API error:", err);
  return res.status(500).json({
    success: false,
    message: env.NODE_ENV === "production" ? "Something went wrong on the server" : (anyErr?.message ?? "Server error"),
  });
}
