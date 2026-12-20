import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((u) => u.replace(/\/+$/, "")),
  SERVER_URL: z
    .string()
    .url()
    .default("http://localhost:5000")
    .transform((u) => u.replace(/\/+$/, "")),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  BETTER_AUTH_SECRET: z.string().min(8, "BETTER_AUTH_SECRET is required"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  IMGBB_API_KEY: z.string().optional().default(""),
  STRIPE_SECRET_KEY: z.string().optional().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(""),
  PAYMENT_MODE: z.enum(["auto", "stripe", "mock"]).default("auto"),
  MAX_UPLOAD_MB: z.coerce.number().default(5),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
});

const parsed = envSchema.safeParse(process.env);

export let envError: string | null = null;

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  console.error("❌ Invalid environment configuration:", details);
  if (process.env.VERCEL) {
    envError = `Invalid environment configuration on Vercel: ${details}`;
  } else {
    process.exit(1);
  }
}

export const env = parsed.success
  ? parsed.data
  : ({
      PORT: 5000,
      NODE_ENV: "production",
      CLIENT_URL: "http://localhost:3000",
      SERVER_URL: "http://localhost:5000",
      MONGODB_URI: "",
      BETTER_AUTH_SECRET: "",
      GEMINI_API_KEY: "",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      IMGBB_API_KEY: "",
      STRIPE_SECRET_KEY: "",
      STRIPE_WEBHOOK_SECRET: "",
      PAYMENT_MODE: "mock",
      MAX_UPLOAD_MB: 5,
      RATE_LIMIT_WINDOW_MS: 900000,
      RATE_LIMIT_MAX: 300,
    } as z.infer<typeof envSchema>);

/** Resolved payment mode: "stripe" only when a key is actually present. */
export const paymentMode: "stripe" | "mock" =
  env.PAYMENT_MODE === "mock"
    ? "mock"
    : env.PAYMENT_MODE === "stripe"
      ? "stripe"
      : env.STRIPE_SECRET_KEY
        ? "stripe"
        : "mock";
