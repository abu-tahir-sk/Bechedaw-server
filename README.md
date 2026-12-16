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
- **AI assistant (Challenge 1)**: `/api/ai/chat` calls Google Gemini with tool-calling grounded in live listings — `GEMINI_API_KEY` lives only in `.env`.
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
`BETTER_AUTH_SECRET`, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `PAYMENT_MODE`, upload + rate-limit settings.

## License

MIT © Bechedaw Team
