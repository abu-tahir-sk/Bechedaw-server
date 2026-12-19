# Bechedaw.com — Server

**The API server of Bechedaw.com, a role-based community buy & sell marketplace for pre-owned goods.**

Express 5 + TypeScript + MongoDB (Mongoose). It verifies the JWTs issued by the
Next.js client's BetterAuth setup, enforces role-based access, runs every search,
filter, sort and aggregation pipeline in MongoDB, and handles payments and the
Gemini shopping assistant.

> Part of the Bechedaw.com project — see the [root README](../README.md) for
> the full feature list and architecture.

**Live URL:** _deployment pending_ — runs locally at `http://localhost:5000`.

## Purpose

Be the single source of truth: amounts, roles, approvals and ownership checks
always happen here — never in the browser.

## Key features

- **JWT verification (Challenge 3)**: `jose` `createRemoteJWKSet` against the client's `/api/auth/jwks`, with issuer/audience checks, then `requireAuth` / `requireRole` / `requireApprovedSeller` middleware. Pending sellers cannot reach seller APIs, and every resource is scoped to its owner.
- **8 collections**: `users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`.
- **Server-side search (Challenge 2)**: `/api/listings` builds MongoDB filters from keyword, category, condition, price range, location, sort and pagination params.
- **Aggregation pipelines (Challenge 4)**: `/api/seller/stats`, `/api/admin/stats`, `/api/admin/trends`, `/api/stats/home`, `/api/reviews/public`.
- **Payments**: Stripe Checkout when `STRIPE_SECRET_KEY` is set, otherwise a simulated gateway; webhook/session verification server-side; duplicate payment and duplicate review guards; admin refunds.
- **AI assistant (Challenge 1)**: `/api/ai/chat` calls Google **Gemini `gemini-2.5-flash`** (configurable via `GEMINI_MODEL`) with tool-calling grounded in live listings — `GEMINI_API_KEY` lives only in `.env` (never sent to the browser); without a key the assistant falls back to its built-in search.
- Image uploads (multer), notifications, Zod request validation, Helmet, CORS, rate limiting, compression, uniform `{success, data}` envelopes.

## Test credentials (created by `npm run seed`)

| Role | Email | Password |
| ---- | ----- | -------- |
| Admin | `admin@bechedaw.com` | `Admin123!` |
| Seller | `seller@bechedaw.com` | `Seller123!` |
| Buyer | `buyer@bechedaw.com` | `Buyer123!` |
| Pending seller | `pending@bechedaw.com` | `Seller123!` |

## Getting started

```bash
npm install
cp .env.example .env
npm run db      # local MongoDB (mongodb-memory-server) on port 27017, dbName bechedaw
npm run seed    # demo users, categories, listings, orders, payments, reviews
npm run dev     # API on http://localhost:5000
```

Other scripts: `npm run build` / `npm run lint` (type-check), `npm run start`,
`npm run images` (download local stock photography into `client/public/images`).

## npm packages

- **Runtime**: `express`, `mongoose`, `zod`, `jose`, `better-auth`, `stripe`, `multer`, `cors`, `helmet`, `cookie-parser`, `compression`, `express-rate-limit`, `dotenv`, `uuid`
- **Tooling**: `typescript`, `tsx`, `nodemon`, `mongodb-memory-server`, `@types/*`

## Environment

See `.env.example`: `PORT`, `CLIENT_URL`, `SERVER_URL`, `MONGODB_URI`,
`BETTER_AUTH_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL` (default
`gemini-2.5-flash`), `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `PAYMENT_MODE`, upload + rate-limit settings.

## Deploying to Vercel

The entry file `src/index.ts` imports `express` directly and does
`export default app`, so Vercel detects this project and runs the whole API as
a **single Function** — no build command or `vercel.json` required. Locally the
same file still calls `app.listen()`, so nothing changes for development.

```bash
npm run build          # tsc --noEmit must pass
# New Vercel project → Root Directory = server → set env vars → vercel --prod
```

Required environment variables on the Vercel project:

| Name | Value |
| ---- | ----- |
| `CLIENT_URL` | the deployed **client** URL (CORS + JWKS origin) |
| `SERVER_URL` | this project's own URL (JWT issuer/audience check) |
| `MONGODB_URI` | a cloud MongoDB, e.g. Atlas free M0 (the local in-memory DB does not apply) |
| `BETTER_AUTH_SECRET` | identical to the client's value |
| `PAYMENT_MODE` | `mock` (or `stripe` + `STRIPE_SECRET_KEY`) |
| `GEMINI_API_KEY` | optional — assistant uses an offline fallback without it |
| `GEMINI_MODEL` | optional — Gemini model (default `gemini-2.5-flash`) |

Seed the cloud database once: `MONGODB_URI="mongodb+srv://..." npm run seed`.

Uploads: on Vercel, files go to `/tmp` (function-instance storage); seeded demo
images live in `client/public/images`, so they are served by the client as-is.

## License

MIT © Bechedaw Team
