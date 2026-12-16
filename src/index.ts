import { createApp } from "./app";
import { connectDB, disconnectDB } from "./db/connection";
import { env } from "./config/env";
import { paymentMode } from "./config/env";

async function bootstrap() {
  await connectDB();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`
┌──────────────────────────────────────────────────┐
│  🛍️  Bechedaw.com API server                     │
│  • http://localhost:${env.PORT}                     │
│  • CORS allowed: ${env.CLIENT_URL.padEnd(32)}│
│  • Payment mode: ${paymentMode.padEnd(31)}│
│  • AI: ${env.GEMINI_API_KEY ? "Gemini configured".padEnd(39) : "offline fallback (no API key)".padEnd(39)}│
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
  process.exit(1);
});
