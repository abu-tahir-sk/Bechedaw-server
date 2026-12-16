import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { env } from "./config/env";
import { publicRouter } from "./routes/public.routes";
import { userRouter } from "./routes/user.routes";
import { sellerRouter } from "./routes/seller.routes";
import { adminRouter } from "./routes/admin.routes";
import { paymentRouter, stripeWebhook } from "./routes/payment.routes";
import { aiRouter } from "./routes/ai.routes";
import { uploadRouter } from "./routes/upload.routes";
import { errorHandler, notFoundHandler } from "./middleware/error";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: [env.CLIENT_URL, env.SERVER_URL],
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
    express.static(path.resolve(process.cwd(), "uploads"), {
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
