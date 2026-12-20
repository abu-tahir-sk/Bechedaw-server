import express from "express";
import type { Express } from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env, envError } from "../config/env";
import { connectDB } from "../db/connection";
import { UPLOAD_DIR } from "../middleware/upload";
import { publicRouter } from "../routes/public.routes";
import { userRouter } from "../routes/user.routes";
import { sellerRouter } from "../routes/seller.routes";
import { adminRouter } from "../routes/admin.routes";
import { paymentRouter, stripeWebhook } from "../routes/payment.routes";
import { aiRouter } from "../routes/ai.routes";
import { uploadRouter } from "../routes/upload.routes";
import { messageRouter } from "../routes/message.routes";
import { errorHandler, notFoundHandler } from "../middleware/error";

/**
 * Configures and returns the Express application.
 *
 * The app instance is created by the caller (`src/index.ts`) so that the entry
 * file has a direct runtime import of `express` — Vercel uses that to detect
 * this project as an Express app and run it as a single Function.
 */
export function createApp(app: Express): Express {
  app.set("trust proxy", 1);

  if (envError) {
    app.use((_req, res) => {
      res.status(500).json({ success: false, message: envError });
    });
    return app;
  }

  // Ensure a MongoDB connection before any request is handled. `connectDB` is
  // idempotent, so locally this is a no-op after bootstrap; on Vercel it opens
  // the connection on each cold start.
  app.use((_req, _res, next) => {
    connectDB().then(() => next(), next);
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    })
  );

  // In local development the client is often opened via 127.0.0.1 or a LAN /
  // tunnel IP instead of localhost; accept those origins too. Production stays
  // locked to the two configured URLs.
  const localClient = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(env.CLIENT_URL);
  const isLocalOrigin = (origin: string) => {
    try {
      const { protocol, hostname: host } = new URL(origin);
      if (protocol !== "http:" && protocol !== "https:") return false;
      if (host === "localhost" || host.endsWith(".local") || !host.includes(".")) return true;
      return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    } catch {
      return false;
    }
  };

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || origin === env.CLIENT_URL || origin === env.SERVER_URL) {
          return callback(null, true);
        }
        if (localClient && isLocalOrigin(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    })
  );

  // Stripe webhook needs the raw request body for signature verification.
  app.use("/api/payments/webhook", express.raw({ type: "*/*" }), stripeWebhook);

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(compression());

  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, message: "Too many requests, please try again shortly." },
    })
  );

  // Uploaded images (listing photos, avatars, documents)
  app.use(
    "/uploads",
    express.static(UPLOAD_DIR, {
      maxAge: "7d",
      fallthrough: false,
    })
  );

  app.use("/api", publicRouter);
  app.use("/api/users", userRouter);
  app.use("/api/seller", sellerRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/payments", paymentRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/uploads", uploadRouter);
  app.use("/api/messages", messageRouter);

  app.get("/", (_req, res) => {
    res.json({
      service: "Bechedaw.com API",
      version: "1.0.0",
      docs: "See README.md",
      health: "/api/health",
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
