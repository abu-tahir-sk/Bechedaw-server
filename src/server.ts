// Direct `express` import + default export: this is the pattern Vercel detects
// for Express apps (entry file `src/index.ts`) and runs as a single Function.
import express from "express";
import { createApp } from "./core/app";
import { connectDB, disconnectDB } from "./db/connection";
import { env, paymentMode } from "./config/env";

const app = createApp(express());

export default app;

/** True when running on Vercel (serverless) instead of a long-lived Node server. */
const serverless = Boolean(process.env.VERCEL);

async function bootstrap() {
  if (serverless) {
    // Vercel invokes the exported app directly — connectDB() runs per-request
    // in createApp() middleware on cold starts.
    console.log(
      `🛍️  Bechedaw.com API ready (serverless) — payment: ${paymentMode}, AI: ${env.GEMINI_API_KEY ? `Gemini (${env.GEMINI_MODEL})` : "offline fallback"}`
    );
    return;
  }

  await connectDB();

  const server = app.listen(env.PORT, () => {
    console.log(`
┌──────────────────────────────────────────────────┐
│  🛍️  Bechedaw.com API server                     │
│  • http://localhost:${env.PORT}                     │
│  • CORS allowed: ${env.CLIENT_URL.padEnd(32)}│
│  • Payment mode: ${paymentMode.padEnd(31)}│
│  • AI: ${(env.GEMINI_API_KEY ? `Gemini configured (${env.GEMINI_MODEL})` : "offline fallback (no API key)").padEnd(39)}│
└──────────────────────────────────────────────────┘`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (err) => {
    console.error("Unhandled rejection:", err);
  });
}

bootstrap().catch((err) => {
  console.error("❌ Failed to start server:", err);
  // Serverless: don't kill the process — the per-request middleware retries
  // the connection, so a transient DB error doesn't take the API down.
  if (serverless) return;
  process.exit(1);
});
