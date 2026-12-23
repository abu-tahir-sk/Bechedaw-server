var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/models/User.ts
var User_exports = {};
__export(User_exports, {
  User: () => User
});
import mongoose6, { Schema as Schema5 } from "mongoose";
var userSchema, User;
var init_User = __esm({
  "src/models/User.ts"() {
    "use strict";
    userSchema = new Schema5(
      {
        _id: { type: Schema5.Types.Mixed, required: true },
        // Supports both seeded String UUIDs and BetterAuth ObjectIds
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        emailVerified: { type: Boolean, default: false },
        image: { type: String, default: "" },
        phone: { type: String, default: "" },
        address: { type: String, default: "" },
        role: { type: String, enum: ["admin", "user", "seller"], default: "user", index: true },
        sellerStatus: {
          type: String,
          enum: ["pending", "approved", "rejected"],
          default: void 0
        },
        businessName: { type: String, default: "" },
        businessDescription: { type: String, default: "" },
        isBanned: { type: Boolean, default: false, index: true },
        wishlist: { type: [String], default: [] },
        password: { type: String }
      },
      { timestamps: true, collection: "users" }
    );
    userSchema.pre(
      ["find", "findOne", "findOneAndUpdate", "updateOne", "deleteOne", "countDocuments"],
      function() {
        const filter = this.getFilter();
        if (typeof filter._id === "string" && mongoose6.isValidObjectId(filter._id)) {
          this.setQuery({
            ...filter,
            _id: { $in: [filter._id, new mongoose6.Types.ObjectId(filter._id)] }
          });
        }
      }
    );
    User = mongoose6.models.User || mongoose6.model("User", userSchema);
  }
});

// src/server.ts
import express2 from "express";

// src/core/app.ts
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";

// src/config/env.ts
import "dotenv/config";
import { z } from "zod";
var envSchema = z.object({
  PORT: z.coerce.number().default(5e3),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z.string().url().default("http://localhost:3000").transform((u) => u.replace(/\/+$/, "")),
  SERVER_URL: z.string().url().default("http://localhost:5000").transform((u) => u.replace(/\/+$/, "")),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  BETTER_AUTH_SECRET: z.string().min(8, "BETTER_AUTH_SECRET is required"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  IMGBB_API_KEY: z.string().optional().default(""),
  STRIPE_SECRET_KEY: z.string().optional().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(""),
  PAYMENT_MODE: z.enum(["auto", "stripe", "mock"]).default("auto"),
  MAX_UPLOAD_MB: z.coerce.number().default(5),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60 * 1e3),
  RATE_LIMIT_MAX: z.coerce.number().default(300)
});
var parsed = envSchema.safeParse(process.env);
var envError = null;
if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  console.error("\u274C Invalid environment configuration:", details);
  if (process.env.VERCEL) {
    envError = `Invalid environment configuration on Vercel: ${details}`;
  } else {
    process.exit(1);
  }
}
var env = parsed.success ? parsed.data : {
  PORT: 5e3,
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
  RATE_LIMIT_WINDOW_MS: 9e5,
  RATE_LIMIT_MAX: 300
};
var paymentMode = env.PAYMENT_MODE === "mock" ? "mock" : env.PAYMENT_MODE === "stripe" ? "stripe" : env.STRIPE_SECRET_KEY ? "stripe" : "mock";

// src/db/connection.ts
import mongoose from "mongoose";
var connected = false;
async function connectDB() {
  if (connected) return;
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.MONGODB_URI, { autoIndex: true });
  connected = true;
  console.log(`\u{1F5C4}\uFE0F  MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}
async function disconnectDB() {
  if (!connected) return;
  await mongoose.connection.close();
  connected = false;
}

// src/middleware/upload.ts
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";

// src/lib/api.ts
var ApiError = class _ApiError extends Error {
  statusCode;
  details;
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, _ApiError.prototype);
  }
  static badRequest(message, details) {
    return new _ApiError(400, message, details);
  }
  static unauthorized(message = "Authentication required") {
    return new _ApiError(401, message);
  }
  static forbidden(message = "You do not have permission to perform this action") {
    return new _ApiError(403, message);
  }
  static notFound(message = "Resource not found") {
    return new _ApiError(404, message);
  }
  static conflict(message, details) {
    return new _ApiError(409, message, details);
  }
};
var asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
var ok = (res, data, statusCode = 200) => res.status(statusCode).json({ success: true, data });

// src/middleware/upload.ts
var UPLOAD_DIR = process.env.VERCEL ? path.join("/tmp", "uploads") : path.resolve(process.cwd(), "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
var allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
var IMGBB_TIMEOUT_MS = 15e3;
var isProductionEnv = () => env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      return cb(ApiError.badRequest("Only image files are allowed (jpg, png, webp, gif, avif)"));
    }
    cb(null, true);
  }
});
function assertValidImageUrl(raw) {
  let parsed2;
  try {
    parsed2 = new URL(raw);
  } catch {
    throw new ApiError(502, "Image upload returned an invalid URL.");
  }
  if (parsed2.protocol !== "http:" && parsed2.protocol !== "https:") {
    throw new ApiError(502, "Image upload returned an unsupported URL protocol.");
  }
  return parsed2.toString();
}
async function uploadToImgBB(file, filename, apiKey) {
  const form = new FormData();
  form.append("key", apiKey);
  form.append("image", file.buffer.toString("base64"));
  form.append("name", filename.replace(/\.[^.]+$/, ""));
  let resp;
  try {
    resp = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(IMGBB_TIMEOUT_MS)
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ApiError(
      isTimeout ? 504 : 502,
      isTimeout ? "Image upload to ImgBB timed out. Please try again." : "Could not reach ImgBB image hosting service."
    );
  }
  const json = await resp.json().catch(() => null);
  const url = json?.data?.url || json?.data?.display_url;
  if (!resp.ok || !json?.success || !url) {
    const code = json?.error?.code;
    const isKeyError = code === 100 || code === 103 || code === 105;
    const message = isKeyError ? "Image hosting service rejected the configured API key." : json?.error?.message || "Image upload to ImgBB failed. Please try again.";
    throw new ApiError(502, message, { provider: "imgbb", code });
  }
  return assertValidImageUrl(url);
}
async function storeUploadedFile(file) {
  if (!file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest("Uploaded image file is empty");
  }
  const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
  const filename = `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
  const imgbbKey = env.IMGBB_API_KEY.trim();
  if (imgbbKey) {
    try {
      const url = await uploadToImgBB(file, filename, imgbbKey);
      return { url, filename, size: file.size };
    } catch (err) {
      if (isProductionEnv()) {
        throw err;
      }
      const reason = err instanceof Error ? err.message : "unknown error";
      console.warn(`\u26A0\uFE0F  ImgBB upload failed (${reason}); falling back to local /uploads.`);
    }
  } else if (isProductionEnv()) {
    throw new ApiError(503, "Image hosting is not configured for production (IMGBB_API_KEY missing).");
  }
  await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), file.buffer);
  return {
    url: assertValidImageUrl(`${env.SERVER_URL}/uploads/${filename}`),
    filename,
    size: file.size
  };
}

// src/routes/public.routes.ts
import { Router } from "express";
import { z as z2 } from "zod";

// src/models/Category.ts
import mongoose2, { Schema } from "mongoose";
var categorySchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, index: true },
    description: { type: String, default: "" },
    image: { type: String, default: "" },
    icon: { type: String, default: "Tag" },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 }
  },
  { timestamps: true }
);
var Category = mongoose2.models.Category || mongoose2.model("Category", categorySchema);

// src/models/Listing.ts
import mongoose3, { Schema as Schema2 } from "mongoose";
var listingSchema = new Schema2(
  {
    title: { type: String, required: true, trim: true, index: "text" },
    description: { type: String, required: true },
    images: { type: [String], default: [] },
    price: { type: Number, required: true, min: 0 },
    categoryId: { type: Schema2.Types.ObjectId, ref: "Category", required: true, index: true },
    condition: {
      type: String,
      enum: ["new", "like-new", "used", "refurbished"],
      required: true
    },
    location: { type: String, required: true, trim: true, index: true },
    sellerId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "sold", "active"],
      default: "pending",
      index: true
    },
    isFeatured: { type: Boolean, default: false, index: true },
    views: { type: Number, default: 0 },
    rejectReason: { type: String, default: "" }
  },
  { timestamps: true }
);
listingSchema.index({ status: 1, createdAt: -1 });
listingSchema.index({ status: 1, price: 1 });
listingSchema.index({ status: 1, views: -1 });
listingSchema.index({ sellerId: 1, createdAt: -1 });
listingSchema.index({ title: "text", description: "text" });
var Listing = mongoose3.models.Listing || mongoose3.model("Listing", listingSchema);

// src/models/Review.ts
import mongoose4, { Schema as Schema3 } from "mongoose";
var reviewSchema = new Schema3(
  {
    orderId: { type: Schema3.Types.ObjectId, ref: "Order", required: true, unique: true },
    reviewerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema3.Types.ObjectId, ref: "Listing", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", trim: true },
    isHidden: { type: Boolean, default: false }
  },
  { timestamps: true }
);
var Review = mongoose4.models.Review || mongoose4.model("Review", reviewSchema);

// src/models/SellerApplication.ts
import mongoose5, { Schema as Schema4 } from "mongoose";
var sellerApplicationSchema = new Schema4(
  {
    userId: { type: String, required: true, index: true },
    businessName: { type: String, required: true, trim: true },
    businessDescription: { type: String, required: true, trim: true },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    nidOrDocument: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true
    },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "" }
  },
  { timestamps: true, collection: "sellerApplications" }
);
sellerApplicationSchema.index(
  { userId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
var SellerApplication = mongoose5.models.SellerApplication || mongoose5.model("SellerApplication", sellerApplicationSchema);

// src/routes/public.routes.ts
init_User();

// src/models/Order.ts
import mongoose7, { Schema as Schema6 } from "mongoose";
var orderSchema = new Schema6(
  {
    buyerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema6.Types.ObjectId, ref: "Listing", required: true },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"],
      default: "pending",
      index: true
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "failed", "refunded"],
      default: "unpaid",
      index: true
    },
    shippingAddress: {
      fullName: { type: String, default: "" },
      phone: { type: String, default: "" },
      line1: { type: String, default: "" },
      city: { type: String, default: "" },
      postalCode: { type: String, default: "" },
      note: { type: String, default: "" }
    },
    timeline: [
      {
        status: { type: String },
        at: { type: Date, default: Date.now },
        note: { type: String, default: "" }
      }
    ],
    cancelReason: { type: String, default: "" }
  },
  { timestamps: true }
);
orderSchema.index({ createdAt: -1 });
var Order = mongoose7.models.Order || mongoose7.model("Order", orderSchema);

// src/services/listingQuery.ts
var num = (v) => {
  if (v === void 0 || v === null || v === "") return void 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : void 0;
};
function parseListingQuery(req, defaultStatus = ["approved"]) {
  const p = req.query;
  const filter = {};
  if (p.status === "any") {
  } else if (p.status) {
    filter.status = p.status;
  } else if (defaultStatus.length) {
    filter.status = { $in: defaultStatus };
  }
  const q = p.q?.trim();
  if (q) {
    filter.$or = [
      { title: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      { description: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }
    ];
  }
  if (p.category) filter.categoryId = p.category;
  const min = num(p.minPrice);
  const max = num(p.maxPrice);
  if (min !== void 0 || max !== void 0) {
    filter.price = {};
    if (min !== void 0) filter.price.$gte = min;
    if (max !== void 0) filter.price.$lte = max;
  }
  if (p.condition) {
    const conditions = p.condition.split(",").filter(Boolean);
    filter.condition = conditions.length > 1 ? { $in: conditions } : conditions[0];
  }
  if (p.location) {
    filter.location = { $regex: p.location.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  if (p.featured === "true") filter.isFeatured = true;
  if (p.sellerId) filter.sellerId = p.sellerId;
  const sorts = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    popular: { views: -1 },
    featured: { isFeatured: -1, createdAt: -1 }
  };
  const sort = sorts[p.sort ?? "newest"] ?? sorts.newest;
  const page = Math.max(1, num(p.page) ?? 1);
  const limit = Math.min(48, Math.max(1, num(p.limit) ?? 12));
  return { filter, page, limit, sort };
}

// src/lib/jwt.ts
import { createRemoteJWKSet, jwtVerify } from "jose";
var jwks = null;
var jwksUrl = "";
function getJwks() {
  const url = `${env.CLIENT_URL}/api/auth/jwks`;
  if (!jwks || jwksUrl !== url) {
    jwksUrl = url;
    jwks = createRemoteJWKSet(new URL(url), {
      cooldownDuration: 6e4,
      cacheMaxAge: 60 * 60 * 1e3
    });
  }
  return jwks;
}
async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: env.CLIENT_URL,
      audience: env.CLIENT_URL
    });
    return payload;
  } catch {
    try {
      const { payload } = await jwtVerify(token, getJwks());
      return payload;
    } catch {
      throw ApiError.unauthorized("Invalid or expired authentication token");
    }
  }
}

// src/middleware/auth.ts
init_User();
function extractToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return null;
}
var requireAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized("Missing authentication token");
  const payload = await verifyToken(token);
  const user = await User.findById(payload.id).lean();
  if (!user) throw ApiError.unauthorized("Account no longer exists");
  if (user.isBanned) throw ApiError.forbidden("This account has been banned by the administrator");
  req.auth = payload;
  req.user = {
    id: String(user._id),
    email: user.email,
    role: user.role,
    sellerStatus: user.sellerStatus,
    name: user.name,
    image: user.image,
    isBanned: user.isBanned
  };
  next();
});
var requireActiveUser = [
  requireAuth,
  (req, _res, next) => {
    if (req.user?.role === "seller" && req.user.sellerStatus === "rejected") {
      throw ApiError.forbidden("Your seller application was rejected. Contact support to continue.");
    }
    next();
  }
];
var requireRole = (...roles) => {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden(`This area is restricted to: ${roles.join(", ")}`));
    }
    next();
  };
};
var requireApprovedSeller = (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.role !== "seller") {
    return next(ApiError.forbidden("A verified seller account is required for this action"));
  }
  if (req.user.sellerStatus !== "approved") {
    return next(
      ApiError.forbidden(
        req.user.sellerStatus === "pending" ? "Your seller account is awaiting admin approval" : "Your seller account is not active"
      )
    );
  }
  next();
};
var optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (token) {
    try {
      const payload = await verifyToken(token);
      const user = await User.findById(payload.id).lean();
      if (user && !user.isBanned) {
        req.auth = payload;
        req.user = {
          id: String(user._id),
          email: user.email,
          role: user.role,
          sellerStatus: user.sellerStatus,
          name: user.name,
          image: user.image,
          isBanned: user.isBanned
        };
      }
    } catch {
    }
  }
  next();
});

// src/middleware/validate.ts
var validateBody = (schema) => (req, _res, next) => {
  req.body = schema.parse(req.body ?? {});
  next();
};

// src/routes/public.routes.ts
var publicRouter = Router();
publicRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    ok(res, {
      status: "ok",
      service: "bechedaw-api",
      time: (/* @__PURE__ */ new Date()).toISOString(),
      db: "connected"
    });
  })
);
publicRouter.get(
  "/categories",
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.all === "true";
    const categories = await Category.find(includeInactive ? {} : { isActive: true }).sort({ order: 1, name: 1 }).lean();
    const counts = await Listing.aggregate([
      { $match: { status: { $in: ["approved", "active", "sold"] } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } }
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c.count]));
    ok(
      res,
      categories.map((c) => ({ ...c, listingCount: map.get(String(c._id)) ?? 0 }))
    );
  })
);
publicRouter.get(
  "/listings",
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req);
    const [items, total] = await Promise.all([
      Listing.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("categoryId", "name slug image").lean(),
      Listing.countDocuments(filter)
    ]);
    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const [sellers, ratingAgg] = await Promise.all([
      User.find({ _id: { $in: sellerIds } }).select("name image role sellerStatus address").lean(),
      Review.aggregate([
        { $match: { sellerId: { $in: sellerIds }, isHidden: false } },
        { $group: { _id: "$sellerId", avg: { $avg: "$rating" }, count: { $sum: 1 } } }
      ])
    ]);
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    const ratingMap = new Map(ratingAgg.map((r) => [r._id, r]));
    const data = items.map((listing) => {
      const seller = sellerMap.get(String(listing.sellerId));
      const rating = ratingMap.get(String(listing.sellerId));
      return {
        ...listing,
        seller: seller ? {
          id: String(seller._id),
          name: seller.name,
          image: seller.image,
          location: seller.address,
          rating: rating ? Math.round(rating.avg * 10) / 10 : null,
          reviewCount: rating?.count ?? 0
        } : null
      };
    });
    ok(res, {
      items: data,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit
    });
  })
);
publicRouter.get(
  "/listings/featured",
  asyncHandler(async (_req, res) => {
    const items = await Listing.find({ isFeatured: true, status: { $in: ["approved", "active"] } }).sort({ createdAt: -1 }).limit(8).populate("categoryId", "name slug image").lean();
    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } }).select("name image address").lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    ok(
      res,
      items.map((l) => ({
        ...l,
        seller: sellerMap.get(String(l.sellerId)) ? {
          id: String(sellerMap.get(String(l.sellerId))._id),
          name: sellerMap.get(String(l.sellerId)).name,
          image: sellerMap.get(String(l.sellerId)).image,
          location: sellerMap.get(String(l.sellerId)).address
        } : null
      }))
    );
  })
);
publicRouter.get(
  "/listings/:id",
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id).populate("categoryId", "name slug image description").lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    const isOwner = req.user?.id === String(listing.sellerId);
    const isAdmin = req.user?.role === "admin";
    if (listing.status !== "approved" && listing.status !== "active" && !isOwner && !isAdmin) {
      throw ApiError.notFound("Listing is not available");
    }
    await Listing.updateOne({ _id: listing._id }, { $inc: { views: 1 } });
    const [seller, reviews, sellerListings] = await Promise.all([
      User.findById(listing.sellerId).select("name image address businessName createdAt").lean(),
      Review.find({ sellerId: String(listing.sellerId), isHidden: false }).sort({ createdAt: -1 }).limit(20).populate("reviewerId", "name image").lean(),
      Listing.find({
        sellerId: String(listing.sellerId),
        status: { $in: ["approved", "active"] },
        _id: { $ne: listing._id }
      }).limit(4).lean()
    ]);
    const agg = await Review.aggregate([
      { $match: { sellerId: String(listing.sellerId), isHidden: false } },
      { $group: { _id: "$sellerId", avg: { $avg: "$rating" }, count: { $sum: 1 } } }
    ]);
    ok(res, {
      ...listing,
      views: listing.views + 1,
      seller: seller ? {
        id: String(seller._id),
        name: seller.name,
        image: seller.image,
        location: seller.address,
        businessName: seller.businessName,
        memberSince: seller.createdAt,
        rating: agg[0] ? Math.round(agg[0].avg * 10) / 10 : null,
        reviewCount: agg[0]?.count ?? 0
      } : null,
      reviews,
      moreFromSeller: sellerListings
    });
  })
);
publicRouter.get(
  "/reviews/public",
  asyncHandler(async (_req, res) => {
    const reviews = await Review.find({ isHidden: false, comment: { $ne: "" } }).sort({ createdAt: -1 }).limit(12).populate("reviewerId", "name image").lean();
    const sellerIds = [...new Set(reviews.map((r) => String(r.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } }).select("name businessName").lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    ok(
      res,
      reviews.map((r) => ({
        _id: r._id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
        reviewer: r.reviewerId,
        seller: sellerMap.get(String(r.sellerId)) ?? null
      }))
    );
  })
);
publicRouter.get(
  "/stats/home",
  asyncHandler(async (_req, res) => {
    const [listings, users, sellers, orders, paidOrders] = await Promise.all([
      Listing.countDocuments({ status: { $in: ["approved", "active"] } }),
      User.countDocuments({ role: { $in: ["user", "seller"] } }),
      User.countDocuments({ role: "seller", sellerStatus: "approved" }),
      Order.countDocuments({}),
      Order.aggregate([
        { $match: { paymentStatus: "paid" } },
        { $group: { _id: null, revenue: { $sum: "$amount" } } }
      ])
    ]);
    ok(res, {
      listings,
      users,
      sellers,
      orders,
      revenue: paidOrders[0]?.revenue ?? 0
    });
  })
);
publicRouter.get(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).select("-password").lean();
    if (!user) throw ApiError.notFound("User not found");
    const [pendingApp, wishlistCount] = await Promise.all([
      SellerApplication.findOne({ userId: user._id, status: "pending" }).lean(),
      Promise.resolve(user.wishlist?.length ?? 0)
    ]);
    ok(res, {
      ...user,
      hasPendingApplication: !!pendingApp,
      wishlistCount
    });
  })
);
var contactSchema = z2.object({
  name: z2.string().trim().min(2, "Name is required").max(100),
  email: z2.string().trim().email("Valid email is required"),
  topic: z2.string().trim().max(100).optional().default("General question"),
  message: z2.string().trim().min(5, "Message must be at least 5 characters").max(2e3)
});
publicRouter.get("/contact", (_req, res) => {
  ok(res, {
    service: "Bechedaw.com Contact API",
    email: "support@bechedaw.com",
    message: "Send a POST request to /api/contact with name, email, topic, and message."
  });
});
publicRouter.post(
  "/contact",
  validateBody(contactSchema),
  asyncHandler(async (req, res) => {
    ok(res, { received: true, at: (/* @__PURE__ */ new Date()).toISOString(), topic: req.body.topic }, 201);
  })
);

// src/routes/user.routes.ts
init_User();
import { Router as Router2 } from "express";
import { z as z3 } from "zod";

// src/models/Payment.ts
import mongoose8, { Schema as Schema7 } from "mongoose";
var paymentSchema = new Schema7(
  {
    orderId: { type: Schema7.Types.ObjectId, ref: "Order", required: true, index: true },
    transactionId: { type: String, required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    method: { type: String, enum: ["stripe", "mock", "sslcommerz"], default: "stripe" },
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
      index: true
    },
    gatewayResponse: { type: Schema7.Types.Mixed, default: {} },
    paidAt: { type: Date }
  },
  { timestamps: true }
);
paymentSchema.index(
  { orderId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "paid" } }
);
var Payment = mongoose8.models.Payment || mongoose8.model("Payment", paymentSchema);

// src/models/Notification.ts
import mongoose9, { Schema as Schema8 } from "mongoose";
var notificationSchema = new Schema8(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: [
        "listing_approved",
        "listing_rejected",
        "seller_application",
        "order_placed",
        "order_shipped",
        "order_delivered",
        "payment_success",
        "review_received",
        "message",
        "account"
      ],
      default: "account"
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: "" },
    isRead: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);
var Notification = mongoose9.models.Notification || mongoose9.model("Notification", notificationSchema);

// src/routes/user.routes.ts
var userRouter = Router2();
userRouter.use(requireAuth);
var profileSchema = z3.object({
  name: z3.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
  phone: z3.string().trim().max(20).optional(),
  address: z3.string().trim().max(200).optional(),
  image: z3.string().trim().max(500).optional(),
  businessName: z3.string().trim().max(120).optional(),
  businessDescription: z3.string().trim().max(1e3).optional()
});
userRouter.patch(
  "/me",
  validateBody(profileSchema),
  asyncHandler(async (req, res) => {
    const updates = req.body;
    if (req.user.role !== "seller") {
      delete updates.businessName;
      delete updates.businessDescription;
    }
    const user = await User.findByIdAndUpdate(req.user.id, updates, {
      new: true,
      runValidators: true
    }).select("-password");
    if (!user) throw ApiError.notFound("User not found");
    ok(res, user);
  })
);
userRouter.get(
  "/stats",
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const [orderAgg, wishlist, recentOrders, recentReviews, reviewAgg] = await Promise.all([
      Order.aggregate([
        { $match: { buyerId: userId, paymentStatus: "paid" } },
        { $group: { _id: null, total: { $sum: 1 }, spent: { $sum: "$amount" } } }
      ]),
      User.findById(userId).select("wishlist").lean(),
      Order.find({ buyerId: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Review.find({ reviewerId: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Review.countDocuments({ reviewerId: userId })
    ]);
    const pending = await Order.countDocuments({ buyerId: userId, status: { $in: ["pending", "confirmed", "shipped"] } });
    ok(res, {
      totalOrders: orderAgg[0]?.total ?? 0,
      totalSpent: orderAgg[0]?.spent ?? 0,
      pendingOrders: pending,
      wishlistCount: wishlist?.wishlist?.length ?? 0,
      reviewCount: reviewAgg,
      recentOrders,
      recentReviews
    });
  })
);
userRouter.get(
  "/wishlist",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).select("wishlist").lean();
    const ids = user?.wishlist ?? [];
    const listings = await Listing.find({ _id: { $in: ids } }).populate("categoryId", "name slug").lean();
    ok(res, listings);
  })
);
userRouter.post(
  "/wishlist/:listingId",
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.listingId).select("_id").lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    const user = await User.findById(req.user.id).select("wishlist").lean();
    const has = (user?.wishlist ?? []).includes(req.params.listingId);
    const updated = await User.findByIdAndUpdate(
      req.user.id,
      has ? { $pull: { wishlist: req.params.listingId } } : { $addToSet: { wishlist: req.params.listingId } },
      { new: true }
    ).select("wishlist");
    ok(res, { wishlist: updated?.wishlist ?? [], saved: !has });
  })
);
userRouter.get(
  "/notifications",
  asyncHandler(async (req, res) => {
    const items = await Notification.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(30).lean();
    const unread = await Notification.countDocuments({ userId: req.user.id, isRead: false });
    ok(res, { items, unread });
  })
);
userRouter.post(
  "/notifications/read-all",
  asyncHandler(async (req, res) => {
    await Notification.updateMany({ userId: req.user.id, isRead: false }, { isRead: true });
    ok(res, { success: true });
  })
);
userRouter.patch(
  "/notifications/:id/read",
  asyncHandler(async (req, res) => {
    await Notification.updateOne(
      { _id: req.params.id, userId: req.user.id },
      { isRead: true }
    );
    ok(res, { success: true });
  })
);
userRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter = { buyerId: req.user.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate({ path: "listingId", select: "title images price condition status" }).lean(),
      Order.countDocuments(filter)
    ]);
    const sellerIds = [...new Set(items.map((o) => String(o.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } }).select("name image businessName").lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String(o.listingId?._id ?? o.listingId),
        seller: sellerMap.get(String(o.sellerId)) ?? null
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
userRouter.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).populate({ path: "listingId", select: "title images price condition description location status categoryId" }).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id && req.user.role !== "admin") {
      throw ApiError.forbidden("You are not allowed to view this order");
    }
    const [seller, payment, review] = await Promise.all([
      User.findById(order.sellerId).select("name image businessName address").lean(),
      Payment.findOne({ orderId: order._id, status: "paid" }).lean(),
      Review.findOne({ orderId: order._id }).lean()
    ]);
    ok(res, {
      ...order,
      listing: order.listingId,
      listingId: String(order.listingId?._id ?? order.listingId),
      seller,
      payment,
      review,
      canReview: order.status === "delivered" && !review,
      canMarkDelivered: order.status === "shipped"
    });
  })
);
var addressSchema = z3.object({
  listingId: z3.string().min(1, "Listing is required"),
  fullName: z3.string().trim().min(2, "Full name is required"),
  phone: z3.string().trim().min(6, "A valid phone number is required"),
  line1: z3.string().trim().min(3, "Address line is required"),
  city: z3.string().trim().min(2, "City is required"),
  postalCode: z3.string().trim().max(12).optional().default(""),
  note: z3.string().trim().max(300).optional().default("")
});
userRouter.post(
  "/orders",
  ...requireActiveUser,
  validateBody(addressSchema),
  asyncHandler(async (req, res) => {
    const { listingId } = req.body;
    if (!listingId) throw ApiError.badRequest("listingId is required");
    const listing = await Listing.findById(listingId).lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    if (!["approved", "active"].includes(listing.status)) {
      throw ApiError.badRequest("This listing is not available for purchase");
    }
    if (String(listing.sellerId) === req.user.id) {
      throw ApiError.badRequest("You cannot buy your own listing");
    }
    const seller = await User.findById(listing.sellerId).lean();
    if (!seller || seller.isBanned || seller.role === "seller" && seller.sellerStatus !== "approved") {
      throw ApiError.badRequest("The seller for this listing is not active");
    }
    const existing = await Order.findOne({
      buyerId: req.user.id,
      listingId: listing._id,
      paymentStatus: { $in: ["unpaid", "paid"] },
      status: { $nin: ["cancelled", "refunded"] }
    }).lean();
    if (existing) {
      throw ApiError.conflict("You already have an order for this listing", { orderId: String(existing._id) });
    }
    const { listingId: _drop, ...shippingAddress } = req.body;
    const order = await Order.create({
      buyerId: req.user.id,
      sellerId: String(listing.sellerId),
      listingId: listing._id,
      amount: listing.price,
      status: "pending",
      paymentStatus: "unpaid",
      shippingAddress,
      timeline: [{ status: "pending", at: /* @__PURE__ */ new Date(), note: "Order created, awaiting payment" }]
    });
    ok(res, order, 201);
  })
);
userRouter.post(
  "/orders/:id/deliver",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id) throw ApiError.forbidden("Not your order");
    if (order.status !== "shipped") throw ApiError.badRequest("Order has not been shipped yet");
    if (order.paymentStatus !== "paid") throw ApiError.badRequest("Order is not paid");
    order.status = "delivered";
    order.timeline.push({ status: "delivered", at: /* @__PURE__ */ new Date(), note: "Buyer confirmed delivery" });
    await order.save();
    ok(res, order);
  })
);
userRouter.post(
  "/orders/:id/cancel",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id && req.user.role !== "admin") {
      throw ApiError.forbidden("Not your order");
    }
    if (order.paymentStatus === "paid") {
      throw ApiError.badRequest("Paid orders cannot be cancelled here - request a refund instead");
    }
    if (["shipped", "delivered", "cancelled", "refunded"].includes(order.status)) {
      throw ApiError.badRequest(`An order with status "${order.status}" cannot be cancelled`);
    }
    order.status = "cancelled";
    order.cancelReason = String(req.body?.reason ?? "Cancelled by buyer");
    order.timeline.push({ status: "cancelled", at: /* @__PURE__ */ new Date(), note: order.cancelReason });
    await order.save();
    ok(res, order);
  })
);
userRouter.get(
  "/reviews",
  asyncHandler(async (req, res) => {
    const items = await Review.find({ reviewerId: req.user.id }).sort({ createdAt: -1 }).populate("listingId", "title images").lean();
    ok(res, items);
  })
);
var reviewSchema2 = z3.object({
  orderId: z3.string().min(1),
  rating: z3.coerce.number().int().min(1, "Rating must be 1-5").max(5, "Rating must be 1-5"),
  comment: z3.string().trim().max(1e3).optional().default("")
});
userRouter.post(
  "/reviews",
  validateBody(reviewSchema2),
  asyncHandler(async (req, res) => {
    const { orderId, rating, comment } = req.body;
    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id) throw ApiError.forbidden("You can only review your own orders");
    if (order.status !== "delivered") throw ApiError.badRequest("Reviews are only allowed for delivered orders");
    const exists = await Review.findOne({ orderId }).lean();
    if (exists) throw ApiError.conflict("You have already reviewed this order");
    const review = await Review.create({
      orderId: order._id,
      reviewerId: req.user.id,
      sellerId: String(order.sellerId),
      listingId: order.listingId,
      rating,
      comment
    });
    ok(res, review, 201);
  })
);

// src/routes/seller.routes.ts
init_User();
import { Router as Router3 } from "express";
import { z as z4 } from "zod";

// src/lib/notify.ts
async function notify(input) {
  try {
    await Notification.create({
      userId: input.userId,
      type: input.type ?? "account",
      title: input.title,
      message: input.message,
      link: input.link ?? ""
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}

// src/routes/seller.routes.ts
var sellerRouter = Router3();
sellerRouter.use(requireAuth);
var applicationSchema = z4.object({
  businessName: z4.string().trim().min(2, "Business name is required").max(120),
  businessDescription: z4.string().trim().min(20, "Please describe your business in at least 20 characters").max(1500),
  phone: z4.string().trim().min(6, "A contact phone number is required").max(20),
  address: z4.string().trim().min(3, "Business address is required").max(200),
  nidOrDocument: z4.string().trim().max(500).optional().default("")
});
sellerRouter.post(
  "/applications",
  validateBody(applicationSchema),
  asyncHandler(async (req, res) => {
    if (req.user.role === "admin") throw ApiError.badRequest("Admin accounts cannot apply as sellers");
    if (req.user.role === "seller" && req.user.sellerStatus === "approved") {
      throw ApiError.conflict("You are already an approved seller");
    }
    const pending = await SellerApplication.findOne({ userId: req.user.id, status: "pending" }).lean();
    if (pending) throw ApiError.conflict("You already have a pending application under review");
    await SellerApplication.updateMany(
      { userId: req.user.id, status: "rejected" },
      { $set: { status: "rejected" } }
    );
    const application = await SellerApplication.create({
      ...req.body,
      userId: req.user.id
    });
    await User.findByIdAndUpdate(req.user.id, {
      role: "seller",
      sellerStatus: "pending",
      businessName: req.body.businessName,
      businessDescription: req.body.businessDescription
    });
    ok(res, application, 201);
  })
);
sellerRouter.get(
  "/applications/me",
  asyncHandler(async (req, res) => {
    const application = await SellerApplication.findOne({ userId: req.user.id }).sort({ createdAt: -1 }).lean();
    ok(res, application ?? null);
  })
);
var listingSchema2 = z4.object({
  title: z4.string().trim().min(5, "Title must be at least 5 characters").max(140),
  description: z4.string().trim().min(20, "Description must be at least 20 characters").max(5e3),
  price: z4.coerce.number().min(1, "Price must be greater than 0").max(1e8),
  categoryId: z4.string().min(1, "Please choose a category"),
  condition: z4.enum(["new", "like-new", "used", "refurbished"]),
  location: z4.string().trim().min(2, "Location is required").max(120),
  images: z4.array(z4.string().trim().max(500)).min(1, "At least one image is required").max(6)
});
sellerRouter.get(
  "/listings",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req, []);
    filter.sellerId = req.user.id;
    if (!filter.status) delete filter.status;
    if (req.query.status && req.query.status !== "any") filter.status = req.query.status;
    const [items, total] = await Promise.all([
      Listing.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Listing.countDocuments(filter)
    ]);
    const byStatus = await Listing.aggregate([
      { $match: { sellerId: req.user.id } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]);
    ok(res, {
      items,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count]))
    });
  })
);
sellerRouter.get(
  "/listings/:id",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.listingId ?? req.params.id).lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    if (String(listing.sellerId) !== req.user.id) throw ApiError.forbidden("This listing belongs to another seller");
    ok(res, listing);
  })
);
sellerRouter.post(
  "/listings",
  requireApprovedSeller,
  validateBody(listingSchema2),
  asyncHandler(async (req, res) => {
    const category = await Category.findById(req.body.categoryId).lean();
    if (!category || !category.isActive) throw ApiError.badRequest("Selected category does not exist");
    const listing = await Listing.create({
      ...req.body,
      sellerId: req.user.id,
      status: "pending",
      // admin approval required before it goes public
      views: 0,
      isFeatured: false
    });
    ok(res, listing, 201);
  })
);
sellerRouter.patch(
  "/listings/:id",
  requireApprovedSeller,
  validateBody(listingSchema2.partial()),
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw ApiError.notFound("Listing not found");
    if (String(listing.sellerId) !== req.user.id) throw ApiError.forbidden("Not your listing");
    if (req.body.categoryId) {
      const category = await Category.findById(req.body.categoryId).lean();
      if (!category) throw ApiError.badRequest("Selected category does not exist");
    }
    if (listing.status === "approved" || listing.status === "active") {
      listing.status = "pending";
    }
    Object.assign(listing, req.body);
    await listing.save();
    ok(res, listing);
  })
);
sellerRouter.delete(
  "/listings/:id",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw ApiError.notFound("Listing not found");
    if (String(listing.sellerId) !== req.user.id) throw ApiError.forbidden("Not your listing");
    const activeOrders = await Order.countDocuments({
      listingId: listing._id,
      status: { $in: ["pending", "confirmed", "shipped"] }
    });
    if (activeOrders > 0) {
      throw ApiError.conflict(
        "This listing has active orders. Cancel or complete them before deleting the listing."
      );
    }
    await listing.deleteOne();
    ok(res, { deleted: true });
  })
);
sellerRouter.get(
  "/stats",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const sellerId = req.user.id;
    const [statusAgg, orderAgg, revenueAgg, pendingShipments, recentOrders, monthly, topCategories] = await Promise.all([
      Listing.aggregate([
        { $match: { sellerId } },
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]),
      Order.aggregate([
        { $match: { sellerId, paymentStatus: "paid" } },
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]),
      Order.aggregate([
        { $match: { sellerId, paymentStatus: "paid" } },
        { $group: { _id: null, revenue: { $sum: "$amount" }, orders: { $sum: 1 } } }
      ]),
      Order.countDocuments({ sellerId, status: "confirmed", paymentStatus: "paid" }),
      Order.find({ sellerId }).sort({ createdAt: -1 }).limit(5).lean(),
      Order.aggregate([
        { $match: { sellerId, paymentStatus: "paid", createdAt: { $gte: new Date(Date.now() - 180 * 864e5) } } },
        {
          $group: {
            _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
            orders: { $sum: 1 },
            revenue: { $sum: "$amount" }
          }
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } }
      ]),
      Listing.aggregate([
        { $match: { sellerId, status: { $in: ["approved", "active", "sold"] } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "categories",
            localField: "_id",
            foreignField: "_id",
            as: "category"
          }
        },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $project: { count: 1, name: "$category.name" } }
      ])
    ]);
    const listings = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
    const orders = Object.fromEntries(orderAgg.map((s) => [s._id, s.count]));
    ok(res, {
      listings: {
        total: statusAgg.reduce((a, b) => a + b.count, 0),
        active: (listings.approved ?? 0) + (listings.active ?? 0),
        pending: listings.pending || 0,
        sold: listings.sold || 0,
        rejected: listings.rejected || 0
      },
      orders: {
        total: orderAgg.reduce((a, b) => a + b.count, 0),
        ...orders
      },
      revenue: revenueAgg[0]?.revenue ?? 0,
      pendingShipments,
      recentOrders,
      monthly,
      topCategories
    });
  })
);
sellerRouter.get(
  "/sales",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter = { sellerId: req.user.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.q) {
      filter.$or = [
        { _id: { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }
      ];
    }
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate({ path: "listingId", select: "title images price" }).lean(),
      Order.countDocuments(filter)
    ]);
    const buyerIds = [...new Set(items.map((o) => String(o.buyerId)))];
    const buyers = await User.find({ _id: { $in: buyerIds } }).select("name email image phone").lean();
    const buyerMap = new Map(buyers.map((b) => [String(b._id), b]));
    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String(o.listingId?._id ?? o.listingId),
        buyer: buyerMap.get(String(o.buyerId)) ?? null
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
sellerRouter.patch(
  "/orders/:id/status",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const next = String(req.body?.status ?? "");
    if (!["shipped", "delivered", "cancelled"].includes(next)) {
      throw ApiError.badRequest("Invalid status transition");
    }
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.sellerId) !== req.user.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus !== "paid") throw ApiError.badRequest("Order is not paid yet");
    const allowed2 = {
      confirmed: ["shipped", "cancelled"],
      shipped: ["delivered", "cancelled"]
    };
    if (!(allowed2[order.status] ?? []).includes(next)) {
      throw ApiError.badRequest(`Cannot move an order from "${order.status}" to "${next}"`);
    }
    order.status = next;
    order.timeline.push({
      status: next,
      at: /* @__PURE__ */ new Date(),
      note: next === "shipped" ? "Seller marked the order as shipped" : next === "delivered" ? "Seller marked the order as delivered" : "Order cancelled by seller"
    });
    await order.save();
    await notify({
      userId: String(order.buyerId),
      type: next === "shipped" ? "order_shipped" : "order_delivered",
      title: `Order ${next}`,
      message: `Your order #${String(order._id).slice(-8).toUpperCase()} is now ${next}.`,
      link: `/dashboard/user/orders/${order._id}`
    });
    ok(res, order);
  })
);
sellerRouter.get(
  "/purchases",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter = { buyerId: req.user.id };
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate({ path: "listingId", select: "title images price condition" }).lean(),
      Order.countDocuments(filter)
    ]);
    ok(res, {
      items: items.map((o) => ({ ...o, listing: o.listingId, listingId: String(o.listingId?._id ?? o.listingId) })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
sellerRouter.get(
  "/payments",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ sellerId: req.user.id }).select("_id").lean();
    const payments = await Payment.find({ orderId: { $in: orders.map((o) => o._id) } }).sort({ createdAt: -1 }).limit(50).lean();
    ok(res, payments);
  })
);
sellerRouter.get(
  "/reviews",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const items = await Review.find({ sellerId: req.user.id, isHidden: false }).sort({ createdAt: -1 }).populate("reviewerId", "name image").lean();
    const agg = await Review.aggregate([
      { $match: { sellerId: req.user.id, isHidden: false } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } }
    ]);
    ok(res, {
      items,
      average: agg[0] ? Math.round(agg[0].avg * 100) / 100 : 0,
      count: agg[0]?.count ?? 0
    });
  })
);

// src/routes/admin.routes.ts
init_User();
import { Router as Router4 } from "express";
import { z as z5 } from "zod";
var adminRouter = Router4();
adminRouter.use(requireAuth, requireRole("admin"));
var slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
adminRouter.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const [
      totalUsers,
      totalSellers,
      pendingSellers,
      listingStatus,
      totalOrders,
      revenueAgg,
      paymentAgg,
      pendingApplications,
      topCategories,
      monthlyOrders,
      recentOrders,
      categoryCounts,
      bannedUsers
    ] = await Promise.all([
      User.countDocuments({ role: { $in: ["user", "seller"] } }),
      User.countDocuments({ role: "seller" }),
      User.countDocuments({ role: "seller", sellerStatus: "pending" }),
      Listing.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Order.countDocuments({}),
      Order.aggregate([
        { $match: { paymentStatus: "paid" } },
        { $group: { _id: null, revenue: { $sum: "$amount" }, count: { $sum: 1 } } }
      ]),
      Payment.aggregate([
        { $match: { status: "paid" } },
        { $group: { _id: "$method", count: { $sum: 1 }, amount: { $sum: "$amount" } } }
      ]),
      SellerApplication.countDocuments({ status: "pending" }),
      Listing.aggregate([
        { $match: { status: { $in: ["approved", "active", "sold"] } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
        { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $project: { count: 1, name: "$category.name", image: "$category.image" } }
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 365 * 864e5) } } },
        {
          $group: {
            _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
            orders: { $sum: 1 },
            revenue: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] } }
          }
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } }
      ]),
      Order.find().sort({ createdAt: -1 }).limit(6).populate("listingId", "title").lean(),
      Category.aggregate([{ $group: { _id: null, count: { $sum: 1 } } }]),
      User.countDocuments({ isBanned: true })
    ]);
    const listings = Object.fromEntries(listingStatus.map((s) => [s._id, s.count]));
    ok(res, {
      totals: {
        users: totalUsers,
        sellers: totalSellers,
        pendingSellers,
        listings: listingStatus.reduce((a, b) => a + b.count, 0),
        listingsByStatus: listings,
        orders: totalOrders,
        revenue: revenueAgg[0]?.revenue ?? 0,
        paidOrders: revenueAgg[0]?.count ?? 0,
        categories: categoryCounts[0]?.count ?? 0,
        pendingApplications,
        bannedUsers
      },
      paymentsByMethod: paymentAgg,
      topCategories,
      monthlyOrders,
      recentOrders
    });
  })
);
adminRouter.get(
  "/trends",
  asyncHandler(async (_req, res) => {
    const since = new Date(Date.now() - 365 * 864e5);
    const [listingTrends, orderTrends, applicationTrends] = await Promise.all([
      Listing.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { "_id.y": 1, "_id.m": 1 } }
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { "_id.y": 1, "_id.m": 1 } }
      ]),
      SellerApplication.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" }, status: "$status" },
            count: { $sum: 1 }
          }
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } }
      ])
    ]);
    ok(res, { listingTrends, orderTrends, applicationTrends });
  })
);
adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.banned === "true") filter.isBanned = true;
    if (req.query.banned === "false") filter.isBanned = false;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const [items, total] = await Promise.all([
      User.find(filter).select("-password").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    ok(res, { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  })
);
adminRouter.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id).select("-password").lean();
    if (!user) throw ApiError.notFound("User not found");
    const [orders, listings, reviews, application] = await Promise.all([
      Order.find({ $or: [{ buyerId: user._id }, { sellerId: user._id }] }).sort({ createdAt: -1 }).limit(10).lean(),
      Listing.find({ sellerId: user._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Review.find({ sellerId: user._id }).sort({ createdAt: -1 }).limit(10).lean(),
      SellerApplication.findOne({ userId: user._id }).sort({ createdAt: -1 }).lean()
    ]);
    ok(res, { user, orders, listings, reviews, application });
  })
);
adminRouter.patch(
  "/users/:id",
  validateBody(
    z5.object({
      isBanned: z5.boolean().optional(),
      role: z5.enum(["admin", "user", "seller"]).optional(),
      sellerStatus: z5.enum(["pending", "approved", "rejected"]).optional(),
      action: z5.enum(["ban", "unban", "promote", "demote"]).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound("User not found");
    if (user.role === "admin" && req.body.action === "ban") {
      throw ApiError.badRequest("You cannot ban an administrator");
    }
    const { action, ...rest } = req.body;
    if (action === "ban") user.isBanned = true;
    if (action === "unban") user.isBanned = false;
    if (action === "promote") {
      user.role = "seller";
      user.sellerStatus = "approved";
      if (!user.businessName) user.businessName = `${user.name}'s Store`;
    }
    if (action === "demote") {
      user.role = "user";
      user.sellerStatus = void 0;
      user.businessName = "";
    }
    if (typeof rest.isBanned === "boolean") user.isBanned = rest.isBanned;
    if (rest.role) user.role = rest.role;
    if (rest.sellerStatus) user.sellerStatus = rest.sellerStatus;
    await user.save();
    await notify({
      userId: String(user._id),
      type: "account",
      title: user.isBanned ? "Account suspended" : "Account updated",
      message: user.isBanned ? "Your account has been suspended by the Bechedaw administration." : "Your account settings were updated by the Bechedaw administration.",
      link: "/dashboard"
    });
    const safe = user.toObject();
    delete safe.password;
    ok(res, safe);
  })
);
adminRouter.get(
  "/users/:id/orders",
  asyncHandler(async (req, res) => {
    const orders = await Order.find({
      $or: [{ buyerId: req.params.id }, { sellerId: req.params.id }]
    }).sort({ createdAt: -1 }).limit(50).populate("listingId", "title images price").lean();
    ok(res, orders);
  })
);
adminRouter.get(
  "/sellers",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter = { role: "seller" };
    if (req.query.sellerStatus) filter.sellerStatus = req.query.sellerStatus;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ name: rx }, { email: rx }, { businessName: rx }];
    }
    const [items, total] = await Promise.all([
      User.find(filter).select("-password").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    const sellerIds = items.map((u) => String(u._id));
    const [listingAgg, orderAgg] = await Promise.all([
      Listing.aggregate([
        { $match: { sellerId: { $in: sellerIds } } },
        { $group: { _id: "$sellerId", count: { $sum: 1 }, views: { $sum: "$views" } } }
      ]),
      Order.aggregate([
        { $match: { sellerId: { $in: sellerIds }, paymentStatus: "paid" } },
        { $group: { _id: "$sellerId", orders: { $sum: 1 }, revenue: { $sum: "$amount" } } }
      ])
    ]);
    const lMap = new Map(listingAgg.map((a) => [String(a._id), a]));
    const oMap = new Map(orderAgg.map((a) => [String(a._id), a]));
    ok(res, {
      items: items.map((u) => ({
        ...u,
        listingCount: lMap.get(String(u._id))?.count ?? 0,
        viewCount: lMap.get(String(u._id))?.views ?? 0,
        orderCount: oMap.get(String(u._id))?.orders ?? 0,
        revenue: oMap.get(String(u._id))?.revenue ?? 0
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
adminRouter.get(
  "/seller-applications",
  asyncHandler(async (req, res) => {
    const status = String(req.query.status ?? "pending");
    const filter = status === "all" ? {} : { status };
    const [items, total, counts] = await Promise.all([
      SellerApplication.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      SellerApplication.countDocuments(filter),
      SellerApplication.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
    ]);
    const userIds = items.map((a) => a.userId);
    const users = await User.find({ _id: { $in: userIds } }).select("name email image phone address role sellerStatus").lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));
    ok(res, {
      items: items.map((a) => ({ ...a, user: uMap.get(String(a.userId)) ?? null })),
      total,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count]))
    });
  })
);
adminRouter.patch(
  "/seller-applications/:id",
  validateBody(
    z5.object({
      decision: z5.enum(["approved", "rejected"]),
      note: z5.string().trim().max(500).optional().default("")
    })
  ),
  asyncHandler(async (req, res) => {
    const application = await SellerApplication.findById(req.params.id);
    if (!application) throw ApiError.notFound("Application not found");
    if (application.status !== "pending") throw ApiError.conflict("Application was already reviewed");
    const { decision, note } = req.body;
    application.status = decision;
    application.reviewedBy = req.user.id;
    application.reviewedAt = /* @__PURE__ */ new Date();
    application.reviewNote = note;
    await application.save();
    if (decision === "approved") {
      await User.findByIdAndUpdate(application.userId, {
        role: "seller",
        sellerStatus: "approved",
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        ...application.address ? { address: application.address } : {}
      });
      await notify({
        userId: application.userId,
        type: "seller_application",
        title: "Seller application approved \u2705",
        message: `Congratulations! "${application.businessName}" is now a verified Bechedaw seller.`,
        link: "/dashboard/seller"
      });
    } else {
      await User.findByIdAndUpdate(application.userId, {
        role: "user",
        sellerStatus: "rejected",
        businessName: "",
        businessDescription: ""
      });
      await notify({
        userId: application.userId,
        type: "seller_application",
        title: "Seller application rejected",
        message: note || "Your seller application was not approved. You can re-apply with updated details.",
        link: "/dashboard/user/become-seller"
      });
    }
    ok(res, application);
  })
);
adminRouter.get(
  "/listings",
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req, []);
    if (req.query.status && req.query.status !== "any") filter.status = req.query.status;
    const q = String(req.query.q ?? "").trim();
    if (q) {
      const rx = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      const matchedSellers = await User.find({
        $or: [{ name: rx }, { businessName: rx }, { email: rx }]
      }).select("_id").lean();
      if (matchedSellers.length > 0 && Array.isArray(filter.$or)) {
        filter.$or.push({ sellerId: { $in: matchedSellers.map((s) => String(s._id)) } });
      }
    }
    const [items, total] = await Promise.all([
      Listing.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("categoryId", "name slug").lean(),
      Listing.countDocuments(filter)
    ]);
    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } }).select("name email businessName sellerStatus isBanned").lean();
    const sMap = new Map(sellers.map((s) => [String(s._id), s]));
    ok(res, {
      items: items.map((l) => ({ ...l, seller: sMap.get(String(l.sellerId)) ?? null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
adminRouter.patch(
  "/listings/:id",
  validateBody(
    z5.object({
      action: z5.enum(["approve", "reject", "feature", "unfeature", "remove", "restore"]),
      reason: z5.string().trim().max(300).optional().default("")
    })
  ),
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw ApiError.notFound("Listing not found");
    const { action, reason } = req.body;
    if (action === "approve") {
      listing.status = "approved";
      listing.rejectReason = "";
      await notify({
        userId: String(listing.sellerId),
        type: "listing_approved",
        title: "Listing approved \u2705",
        message: `"${listing.title}" is now live on the marketplace.`,
        link: `/listings/${listing._id}`
      });
    }
    if (action === "reject") {
      listing.status = "rejected";
      listing.rejectReason = reason || "Does not meet marketplace guidelines";
      await notify({
        userId: String(listing.sellerId),
        type: "listing_rejected",
        title: "Listing rejected",
        message: `"${listing.title}" was not approved: ${listing.rejectReason}`,
        link: "/dashboard/seller/listings"
      });
    }
    if (action === "feature") listing.isFeatured = true;
    if (action === "unfeature") listing.isFeatured = false;
    if (action === "remove") listing.status = "rejected";
    if (action === "restore" && listing.status === "rejected") listing.status = "pending";
    await listing.save();
    ok(res, listing);
  })
);
adminRouter.delete(
  "/listings/:id",
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw ApiError.notFound("Listing not found");
    const hasOrders = await Order.countDocuments({ listingId: listing._id, paymentStatus: "paid" });
    if (hasOrders) throw ApiError.conflict("This listing has paid orders and cannot be hard-deleted");
    await listing.deleteOne();
    ok(res, { deleted: true });
  })
);
var categorySchema2 = z5.object({
  name: z5.string().trim().min(2, "Category name is required").max(60),
  description: z5.string().trim().max(400).optional().default(""),
  image: z5.string().trim().max(500).optional().default(""),
  icon: z5.string().trim().max(40).optional().default("Tag"),
  isActive: z5.boolean().optional().default(true),
  order: z5.coerce.number().optional().default(0)
});
adminRouter.post(
  "/categories",
  validateBody(categorySchema2),
  asyncHandler(async (req, res) => {
    const exists = await Category.findOne({ slug: slugify(req.body.name) }).lean();
    if (exists) throw ApiError.conflict("A category with this name already exists");
    const category = await Category.create({ ...req.body, slug: slugify(req.body.name) });
    ok(res, category, 201);
  })
);
adminRouter.patch(
  "/categories/:id",
  validateBody(categorySchema2.partial()),
  asyncHandler(async (req, res) => {
    const category = await Category.findById(req.params.id);
    if (!category) throw ApiError.notFound("Category not found");
    if (req.body.name && req.body.name !== category.name) {
      const dup = await Category.findOne({ slug: slugify(req.body.name), _id: { $ne: category._id } }).lean();
      if (dup) throw ApiError.conflict("A category with this name already exists");
      category.slug = slugify(req.body.name);
    }
    Object.assign(category, req.body);
    await category.save();
    ok(res, category);
  })
);
adminRouter.delete(
  "/categories/:id",
  asyncHandler(async (req, res) => {
    const category = await Category.findById(req.params.id);
    if (!category) throw ApiError.notFound("Category not found");
    const attached = await Listing.countDocuments({ categoryId: category._id });
    if (attached > 0) {
      throw ApiError.conflict(
        `This category has ${attached} listing(s) attached. Move or delete them first.`
      );
    }
    await category.deleteOne();
    ok(res, { deleted: true });
  })
);
adminRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ _id: rx }, { buyerId: rx }, { sellerId: rx }];
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(String(req.query.from));
      if (req.query.to) {
        const to = new Date(String(req.query.to));
        to.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = to;
      }
    }
    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("listingId", "title images price").lean(),
      Order.countDocuments(filter)
    ]);
    const ids = [...new Set(items.flatMap((o) => [String(o.buyerId), String(o.sellerId)]))];
    const users = await User.find({ _id: { $in: ids } }).select("name email").lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));
    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String(o.listingId?._id ?? o.listingId),
        buyer: uMap.get(String(o.buyerId)) ?? null,
        seller: uMap.get(String(o.sellerId)) ?? null
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
adminRouter.patch(
  "/orders/:id/refund",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (order.paymentStatus !== "paid") throw ApiError.badRequest("Only paid orders can be refunded");
    if (order.status === "refunded") throw ApiError.conflict("Order is already refunded");
    order.status = "refunded";
    order.paymentStatus = "refunded";
    order.timeline.push({
      status: "refunded",
      at: /* @__PURE__ */ new Date(),
      note: "Refund issued by administrator"
    });
    await order.save();
    await Payment.updateMany(
      { orderId: order._id, status: "paid" },
      { $set: { status: "refunded", gatewayResponse: { refundedAt: (/* @__PURE__ */ new Date()).toISOString(), by: req.user.id } } }
    );
    await Promise.all([
      notify({
        userId: String(order.buyerId),
        type: "payment_success",
        title: "Refund processed",
        message: `Your payment of \u09F3${order.amount.toLocaleString()} was refunded.`,
        link: `/dashboard/user/orders/${order._id}`
      }),
      notify({
        userId: String(order.sellerId),
        type: "account",
        title: "Order refunded",
        message: `Order #${String(order._id).slice(-8).toUpperCase()} was refunded by the administration.`,
        link: "/dashboard/seller/sales"
      })
    ]);
    ok(res, order);
  })
);
adminRouter.get(
  "/transactions",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.method) filter.method = req.query.method;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.transactionId = rx;
    }
    const [items, total, summary] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } }
      ])
    ]);
    const orderIds = items.map((p) => p.orderId);
    const orders = await Order.find({ _id: { $in: orderIds } }).select("buyerId sellerId listingId").lean();
    const oMap = new Map(orders.map((o) => [String(o._id), o]));
    const userIds = [
      ...new Set(orders.flatMap((o) => [String(o.buyerId), String(o.sellerId)]))
    ];
    const users = await User.find({ _id: { $in: userIds } }).select("name email").lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));
    ok(res, {
      items: items.map((p) => {
        const order = oMap.get(String(p.orderId));
        return {
          ...p,
          buyer: order ? uMap.get(String(order.buyerId)) ?? null : null,
          seller: order ? uMap.get(String(order.sellerId)) ?? null : null,
          orderId: String(p.orderId)
        };
      }),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      summary
    });
  })
);
adminRouter.get(
  "/reviews",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter = {};
    if (req.query.hidden === "true") filter.isHidden = true;
    if (req.query.hidden === "false") filter.isHidden = false;
    if (req.query.rating) filter.rating = Number(req.query.rating);
    const [items, total] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("reviewerId", "name email image").populate("listingId", "title images").lean(),
      Review.countDocuments(filter)
    ]);
    const sellerIds = [...new Set(items.map((r) => String(r.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } }).select("name businessName").lean();
    const sMap = new Map(sellers.map((s) => [String(s._id), s]));
    ok(res, {
      items: items.map((r) => ({ ...r, seller: sMap.get(String(r.sellerId)) ?? null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  })
);
adminRouter.patch(
  "/reviews/:id",
  validateBody(z5.object({ action: z5.enum(["hide", "show", "delete"]) })),
  asyncHandler(async (req, res) => {
    const review = await Review.findById(req.params.id);
    if (!review) throw ApiError.notFound("Review not found");
    if (req.body.action === "delete") {
      await review.deleteOne();
      return ok(res, { deleted: true });
    }
    review.isHidden = req.body.action === "hide";
    await review.save();
    ok(res, review);
  })
);

// src/routes/payment.routes.ts
import { Router as Router5 } from "express";
import Stripe from "stripe";
import { randomUUID as randomUUID2 } from "node:crypto";
import { z as z6 } from "zod";
init_User();
var paymentRouter = Router5();
var stripe = paymentMode === "stripe" ? new Stripe(env.STRIPE_SECRET_KEY) : null;
function toPublicImageUrl(image) {
  if (typeof image !== "string") return null;
  const raw = image.trim();
  if (!raw) return null;
  const candidate = raw.startsWith("/") ? `${raw.startsWith("/uploads/") ? env.SERVER_URL : env.CLIENT_URL}${raw}` : raw;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
async function completePayment(opts) {
  const order = await Order.findById(opts.orderId);
  if (!order) throw ApiError.notFound("Order not found");
  if (["cancelled", "refunded"].includes(order.status)) {
    throw ApiError.badRequest("This order was cancelled and cannot be paid");
  }
  if (order.paymentStatus === "paid") {
    throw ApiError.conflict("This order has already been paid for");
  }
  if (Math.abs(order.amount - opts.amount) > 0.01) {
    throw ApiError.badRequest("Payment amount does not match the order total");
  }
  const payment = await Payment.findOneAndUpdate(
    { orderId: order._id, status: "paid" },
    { $setOnInsert: {} },
    { new: false }
  ).lean();
  if (payment) throw ApiError.conflict("A payment already exists for this order");
  const existingPending = await Payment.findOne({
    orderId: order._id,
    transactionId: opts.transactionId
  }).lean();
  let doc;
  if (existingPending) {
    doc = await Payment.findOneAndUpdate(
      { _id: existingPending._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "paid",
          amount: order.amount,
          method: opts.method,
          gatewayResponse: opts.gatewayResponse ?? {},
          paidAt: /* @__PURE__ */ new Date()
        }
      },
      { new: true }
    );
    if (!doc) throw ApiError.conflict("This payment was already processed");
  } else {
    doc = await Payment.create({
      orderId: order._id,
      transactionId: opts.transactionId,
      amount: order.amount,
      method: opts.method,
      status: "paid",
      gatewayResponse: opts.gatewayResponse ?? {},
      paidAt: /* @__PURE__ */ new Date()
    });
  }
  order.paymentStatus = "paid";
  order.status = "confirmed";
  order.timeline.push({
    status: "confirmed",
    at: /* @__PURE__ */ new Date(),
    note: `Payment confirmed (${opts.method})`
  });
  await order.save();
  await Promise.all([
    notify({
      userId: String(order.buyerId),
      type: "payment_success",
      title: "Payment successful \u{1F389}",
      message: `Your payment of \u09F3${order.amount.toLocaleString()} for order #${String(order._id).slice(-8).toUpperCase()} was successful.`,
      link: `/dashboard/user/orders/${order._id}`
    }),
    notify({
      userId: String(order.sellerId),
      type: "order_placed",
      title: "New order received",
      message: `A paid order for \u09F3${order.amount.toLocaleString()} is waiting for you to ship.`,
      link: `/dashboard/seller/sales`
    })
  ]);
  return { order, payment: doc };
}
paymentRouter.post(
  "/checkout",
  requireAuth,
  validateBody(z6.object({ orderId: z6.string().min(1) })),
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.body.orderId).populate({ path: "listingId", select: "title images price" }).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus === "paid") throw ApiError.conflict("Order is already paid");
    if (["cancelled", "refunded"].includes(order.status)) {
      throw ApiError.badRequest("This order can no longer be paid");
    }
    const alreadyPaid = await Payment.findOne({ orderId: order._id, status: "paid" }).lean();
    if (alreadyPaid) throw ApiError.conflict("This order already has a successful payment");
    let payment = await Payment.findOne({ orderId: order._id, status: "pending" }).lean();
    if (!payment) {
      payment = await Payment.create({
        orderId: order._id,
        transactionId: `txn_${randomUUID2().replace(/-/g, "")}`,
        amount: order.amount,
        method: paymentMode === "stripe" ? "stripe" : "mock",
        status: "pending",
        gatewayResponse: {}
      });
    }
    if (paymentMode === "stripe" && stripe) {
      const listing = order.listingId;
      const images = (listing?.images ?? []).map(toPublicImageUrl).filter((u) => Boolean(u)).slice(0, 8);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "bdt",
              unit_amount: Math.round(order.amount * 100),
              product_data: {
                name: listing?.title ?? "Bechedaw order",
                description: `Order #${String(order._id).slice(-8).toUpperCase()}`,
                ...images.length ? { images } : {}
              }
            }
          }
        ],
        metadata: { orderId: String(order._id), transactionId: payment.transactionId },
        client_reference_id: String(order._id),
        success_url: `${env.CLIENT_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}&orderId=${order._id}`,
        cancel_url: `${env.CLIENT_URL}/checkout/cancel?orderId=${order._id}`
      });
      await Payment.updateOne(
        { _id: payment._id },
        { $set: { "gatewayResponse.sessionId": session.id } }
      );
      return ok(res, { mode: "stripe", url: session.url, transactionId: payment.transactionId });
    }
    return ok(res, {
      mode: "mock",
      url: `${env.CLIENT_URL}/checkout/mock?orderId=${order._id}&txn=${payment.transactionId}`,
      transactionId: payment.transactionId
    });
  })
);
async function stripeWebhook(req, res) {
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).json({ success: false, message: "Stripe webhook is not configured" });
  }
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ success: false, message: `Webhook signature verification failed: ${err.message}` });
  }
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const orderId = session.metadata?.orderId;
    const transactionId = session.metadata?.transactionId;
    if (orderId && transactionId) {
      try {
        await completePayment({
          orderId,
          transactionId,
          method: "stripe",
          amount: (session.amount_total ?? 0) / 100,
          gatewayResponse: { sessionId: session.id, paymentIntent: String(session.payment_intent) }
        });
      } catch (err) {
        console.error("Webhook fulfilment failed:", err);
      }
    }
  }
  res.json({ received: true });
}
paymentRouter.get(
  "/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = String(req.query.session_id ?? "");
    const orderId = String(req.query.orderId ?? "");
    if (!sessionId || !orderId) throw ApiError.badRequest("session_id and orderId are required");
    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus === "paid") return ok(res, { alreadyPaid: true, orderId });
    if (!stripe) throw ApiError.badRequest("Stripe is not configured on this deployment");
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") {
      throw ApiError.badRequest("Payment was not completed");
    }
    if (session.metadata?.orderId !== orderId) {
      throw ApiError.badRequest("Payment session does not match this order");
    }
    const payment = await Payment.findOne({ orderId: order._id }).lean();
    const { order: updated } = await completePayment({
      orderId,
      transactionId: payment?.transactionId ?? `txn_${randomUUID2().replace(/-/g, "")}`,
      method: "stripe",
      amount: (session.amount_total ?? 0) / 100,
      gatewayResponse: { sessionId: session.id }
    });
    ok(res, { orderId: String(updated._id), status: updated.status, paymentStatus: updated.paymentStatus });
  })
);
paymentRouter.post(
  "/mock/complete",
  requireAuth,
  validateBody(z6.object({ orderId: z6.string().min(1), success: z6.boolean().optional().default(true) })),
  asyncHandler(async (req, res) => {
    if (paymentMode === "stripe") throw ApiError.badRequest("Stripe is enabled; use the hosted checkout instead");
    const { orderId, success } = req.body;
    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus === "paid") return ok(res, { alreadyPaid: true });
    if (!success) {
      await Payment.updateOne({ orderId, status: "pending" }, { $set: { status: "failed" } });
      throw ApiError.badRequest("Payment was declined by the simulated gateway");
    }
    const pending = await Payment.findOne({ orderId, status: "pending" }).lean();
    const { order: updated } = await completePayment({
      orderId,
      transactionId: pending?.transactionId ?? `txn_${randomUUID2().replace(/-/g, "")}`,
      method: "mock",
      amount: order.amount,
      gatewayResponse: { simulated: true, at: (/* @__PURE__ */ new Date()).toISOString() }
    });
    ok(res, { orderId: String(updated._id), status: updated.status, paymentStatus: updated.paymentStatus });
  })
);
paymentRouter.get(
  "/my",
  requireAuth,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({
      $or: [{ buyerId: req.user.id }, ...req.user.role === "seller" ? [{ sellerId: req.user.id }] : []]
    }).select("_id").lean();
    const payments = await Payment.find({ orderId: { $in: orders.map((o) => o._id) } }).sort({ createdAt: -1 }).limit(50).lean();
    const populated = await Promise.all(
      payments.map(async (p) => {
        const order = await Order.findById(p.orderId).select("buyerId sellerId status listingId").populate({ path: "listingId", select: "title images" }).lean();
        const buyer = order ? await User.findById(order.buyerId).select("name email").lean() : null;
        const seller = order ? await User.findById(order.sellerId).select("name businessName").lean() : null;
        return { ...p, order, buyer, seller };
      })
    );
    ok(res, populated);
  })
);

// src/routes/ai.routes.ts
import { Router as Router6 } from "express";
import { z as z7 } from "zod";
var aiRouter = Router6();
var geminiUrl = () => `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`;
var chatSchema = z7.object({
  messages: z7.array(
    z7.object({
      role: z7.enum(["user", "assistant"]),
      content: z7.string().min(1).max(2e3)
    })
  ).min(1).max(30),
  context: z7.object({
    page: z7.string().max(120).optional(),
    categoryId: z7.string().max(64).optional()
  }).optional()
});
var tools = [
  {
    functionDeclarations: [
      {
        name: "search_listings",
        description: "Search real product listings on Bechedaw.com. Returns live listings with id, title, price, condition, location and image. Always use this before recommending a product.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Keywords to match against title and description" },
            categoryName: { type: "string", description: "Category name such as Electronics, Furniture" },
            minPrice: { type: "number", description: "Minimum price in BDT" },
            maxPrice: { type: "number", description: "Maximum price in BDT" },
            condition: {
              type: "string",
              enum: ["new", "like-new", "used", "refurbished"],
              description: "Preferred condition"
            },
            location: { type: "string", description: "City or area such as Dhaka, Chattogram" },
            sort: { type: "string", enum: ["newest", "price_asc", "price_desc", "popular"] },
            limit: { type: "number", description: "Number of results, default 6, max 12" }
          },
          required: []
        }
      },
      {
        name: "list_categories",
        description: "List all active product categories with their live listing counts.",
        parameters: { type: "object", properties: {} }
      },
      {
        name: "get_platform_help",
        description: "Return authoritative answers about how Bechedaw.com works: registration, becoming a seller, listing approval, payments, orders, reviews and safety rules.",
        parameters: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              enum: [
                "selling",
                "buying",
                "payments",
                "reviews",
                "seller-approval",
                "listing-approval",
                "orders",
                "safety",
                "account"
              ],
              description: "The help topic the user asked about"
            }
          },
          required: ["topic"]
        }
      }
    ]
  }
];
async function runTool(name, args) {
  if (name === "list_categories") {
    const categories = await Category.find({ isActive: true }).sort({ order: 1, name: 1 }).lean();
    const counts = await Listing.aggregate([
      { $match: { status: { $in: ["approved", "active"] } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } }
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c.count]));
    return {
      name,
      result: categories.map((c) => ({
        id: String(c._id),
        name: c.name,
        slug: c.slug,
        listingCount: map.get(String(c._id)) ?? 0
      }))
    };
  }
  if (name === "get_platform_help") {
    return { name, result: PLATFORM_HELP[args.topic] ?? PLATFORM_HELP.account };
  }
  const filter = { status: { $in: ["approved", "active"] } };
  if (args.query) {
    const rx = { $regex: String(args.query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (args.categoryName) {
    const cat = await Category.findOne({
      name: { $regex: String(args.categoryName), $options: "i" }
    }).lean();
    if (cat) filter.categoryId = cat._id;
  }
  if (args.condition) filter.condition = args.condition;
  if (args.location) {
    filter.location = {
      $regex: String(args.location).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i"
    };
  }
  const price = {};
  if (typeof args.minPrice === "number") price.$gte = args.minPrice;
  if (typeof args.maxPrice === "number") price.$lte = args.maxPrice;
  if (Object.keys(price).length) filter.price = price;
  const sorts = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    popular: { views: -1 }
  };
  const limit = Math.min(12, Math.max(1, Number(args.limit) || 6));
  const items = await Listing.find(filter).sort(sorts[args.sort] ?? sorts.newest).limit(limit).populate("categoryId", "name").lean();
  const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
  const sellers = await (await Promise.resolve().then(() => (init_User(), User_exports))).User.find({ _id: { $in: sellerIds } }).select("name address").lean();
  const sMap = new Map(sellers.map((s) => [String(s._id), s]));
  return {
    name,
    result: items.map((l) => ({
      id: String(l._id),
      title: l.title,
      price: l.price,
      condition: l.condition,
      location: l.location,
      category: l.categoryId?.name ?? "",
      image: l.images[0] ?? "",
      url: `/listings/${l._id}`,
      seller: sMap.get(String(l.sellerId))?.name ?? "Verified seller",
      views: l.views
    }))
  };
}
var PLATFORM_HELP = {
  selling: "To sell on Bechedaw.com: 1) Register and choose 'I want to Sell'. 2) A Bechedaw admin reviews your seller application (usually within 24 hours). 3) Once approved, open Seller Dashboard > My Listings > Create Listing with title, images, price, category, condition and location. 4) The listing goes through admin moderation before it appears publicly. 5) When someone buys, you ship the item and mark the order shipped; the buyer then marks it delivered.",
  buying: "To buy: browse or search listings, open a listing and press 'Buy Now', confirm your shipping address on the checkout page and pay securely online. The order appears in Dashboard > My Orders. When the seller ships it, press 'Mark as Delivered' and leave a rating and review for the seller.",
  payments: `Bechedaw processes payments through a secure payment gateway (${paymentMode === "stripe" ? "Stripe" : "the integrated gateway"}). The amount is always read from our database, never from the browser. Payment status is tracked separately from order status: unpaid -> paid, and orders move pending -> confirmed -> shipped -> delivered. A paid order can be refunded by an administrator.`,
  reviews: "You can leave exactly one review per order, and only after the order status becomes 'delivered'. Ratings are 1-5 stars with an optional comment. Reviews feed the seller trust score shown on listings, and administrators can hide abusive reviews.",
  "seller-approval": "Seller approval is manual and protects buyers: your application (business name, description, contact details and NID/document) is reviewed by an admin. Approved sellers can create listings; rejected sellers stay regular buyers and can re-apply from Dashboard > Become a Seller.",
  "listing-approval": "Every new listing starts as 'pending'. An admin approves or rejects it with a reason. Approved listings appear on Browse Listings and the home page; editing an approved listing sends it back to moderation.",
  orders: "Order statuses: pending (created), confirmed (paid), shipped (seller dispatched it), delivered (buyer confirmed), cancelled or refunded. Payment status is tracked separately: unpaid, paid, failed, refunded.",
  safety: "Bechedaw verifies sellers through admin approval, moderates every listing, keeps payments inside the platform and records reviews per delivered order. Never pay outside the platform - off-site payments cannot be protected.",
  account: "You can register as a buyer or a seller. Buyers can browse, buy, wishlist and review. Sellers additionally manage listings and sales. Administrators moderate the whole platform. Update your details anytime in Dashboard > Profile Settings."
};
aiRouter.post(
  "/chat",
  requireAuth,
  validateChat,
  asyncHandler(async (req, res) => {
    const { messages, context } = req.body;
    const userMessage = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
    if (!env.GEMINI_API_KEY) {
      const { text, listings } = await offlineAnswer(userMessage, context);
      return ok(res, { reply: text, listings, degraded: true });
    }
    const systemInstruction = `You are "Bechedaw Assistant", the official shopping assistant of Bechedaw.com - a community buy & sell marketplace for pre-owned goods in Bangladesh (prices in BDT, \u09F3).

Rules:
- You MUST call search_listings before recommending any product. Never invent listings, prices, images or availability.
- If a tool returns no results, say so honestly and suggest broadening the search (price, location, condition, category).
- Use get_platform_help for questions about buying, selling, payments, reviews, orders, approvals and safety.
- Use list_categories to suggest categories.
- Keep answers short (max 120 words), friendly and concrete. Use plain text, no markdown tables.
- Prices are in Bangladeshi Taka (\u09F3). Always mention the price and location of a recommendation.
- When you recommend products, end your reply with a short line: "RECOMMENDED: <id1>,<id2>" using listing ids returned by the tool, so the UI can render product cards.
- If the user wants to buy, tell them to open the listing and press Buy Now.
${context?.page ? `The user is currently on: ${context.page}.` : ""}`;
    const contents = messages.map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.content }]
    }));
    const callGemini = async () => {
      const response = await fetch(`${geminiUrl()}?key=${env.GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          tools,
          generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
        })
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Gemini API error ${response.status}: ${detail.slice(0, 300)}`);
      }
      return response.json();
    };
    try {
      const collected = [];
      let data = await callGemini();
      for (let round = 0; round < 4; round++) {
        const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.functionCall);
        if (!part) break;
        const call = part.functionCall;
        const toolResult = await runTool(call.name, call.args ?? {});
        collected.push(toolResult);
        contents.push({ role: "model", parts: [{ functionCall: call }] });
        contents.push({
          role: "user",
          parts: [{ functionResponse: { name: call.name, response: toolResult.result } }]
        });
        data = await callGemini();
      }
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || "Sorry, I could not generate a response right now.";
      const listings = collected.filter((c) => c.name === "search_listings").flatMap((c) => c.result ?? []).slice(0, 8);
      const ids = [...text.matchAll(/RECOMMENDED:\s*([^\n]+)/g)].flatMap((m) => m[1].split(",")).map((s) => s.trim()).filter(Boolean);
      const recommended = ids.length ? listings.filter((l) => ids.includes(l.id)) : listings.slice(0, 3);
      ok(res, {
        reply: text.replace(/RECOMMENDED:[^\n]*/g, "").trim(),
        listings: recommended,
        degraded: false
      });
    } catch (err) {
      console.error("AI assistant error:", err);
      const { text, listings } = await offlineAnswer(userMessage, context);
      ok(res, {
        reply: `\u26A0\uFE0F The AI service is temporarily unavailable, so I used Bechedaw's built-in search instead.

${text}`,
        listings,
        degraded: true
      });
    }
  })
);
function validateChat(req, _res, next) {
  const parsed2 = chatSchema.safeParse(req.body);
  if (!parsed2.success) {
    return next(ApiError.badRequest("Invalid chat payload", parsed2.error.issues));
  }
  req.body = parsed2.data;
  next();
}
async function offlineAnswer(message, context) {
  const words = message.toLowerCase().split(/[^a-z0-9৳]+/).filter((w) => w.length > 2);
  const priceMatch = message.match(/(\d[\d,]*)\s*(k|000)?/i);
  let maxPrice;
  if (priceMatch) {
    const n = Number(priceMatch[1].replace(/,/g, ""));
    maxPrice = /k/i.test(priceMatch[2] ?? "") ? n * 1e3 : n;
  }
  const filter = { status: { $in: ["approved", "active"] } };
  if (words.length) {
    const rx = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    filter.$or = [{ title: { $regex: rx, $options: "i" } }, { description: { $regex: rx, $options: "i" } }];
  }
  if (maxPrice && maxPrice < 1e6) filter.price = { $lte: maxPrice };
  let listings = await Listing.find(filter).sort({ views: -1 }).limit(6).lean();
  if (!listings.length) {
    listings = await Listing.find({ status: { $in: ["approved", "active"] } }).sort({ views: -1 }).limit(6).lean();
  }
  const formatted = listings.map((l) => ({
    id: String(l._id),
    title: l.title,
    price: l.price,
    condition: l.condition,
    location: l.location,
    image: l.images[0] ?? "",
    url: `/listings/${l._id}`
  }));
  const faqTopic = Object.keys(PLATFORM_HELP).find(
    (k) => message.toLowerCase().includes(k.split("-")[0])
  );
  const header = faqTopic ? PLATFORM_HELP[faqTopic] : `Here ${formatted.length ? "are" : "were"} the closest matches I found on Bechedaw${maxPrice ? ` under \u09F3${maxPrice.toLocaleString()}` : ""}:`;
  const lines = formatted.map(
    (l) => `\u2022 ${l.title} \u2014 \u09F3${l.price.toLocaleString()} (${l.condition}, ${l.location})`
  );
  return {
    text: [header, "", ...lines, "", "Open a listing and press Buy Now to purchase."].filter(Boolean).join("\n"),
    listings: formatted
  };
}

// src/routes/upload.routes.ts
import { Router as Router7 } from "express";
var uploadRouter = Router7();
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
    const files = req.files ?? [];
    if (!files.length) throw ApiError.badRequest("No image files were provided");
    const stored = await Promise.all(files.map(storeUploadedFile));
    ok(res, stored, 201);
  })
);

// src/routes/message.routes.ts
import { Router as Router8 } from "express";
import mongoose11 from "mongoose";
import { z as z8 } from "zod";

// src/models/Message.ts
import mongoose10, { Schema as Schema9 } from "mongoose";
var messageSchema = new Schema9(
  {
    listingId: { type: Schema9.Types.ObjectId, ref: "Listing", required: true, index: true },
    senderId: { type: String, ref: "User", required: true, index: true },
    receiverId: { type: String, ref: "User", required: true, index: true },
    content: { type: String, required: true, trim: true, maxlength: 1e3 },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: true }
);
messageSchema.index({ listingId: 1, senderId: 1, receiverId: 1, createdAt: 1 });
var Message = mongoose10.model("Message", messageSchema);

// src/routes/message.routes.ts
init_User();
var messageRouter = Router8();
messageRouter.use(requireAuth);
var sendSchema = z8.object({
  listingId: z8.string().min(1),
  receiverId: z8.string().min(1),
  content: z8.string().trim().min(1, "Message cannot be empty").max(1e3)
});
messageRouter.get(
  "/threads",
  asyncHandler(async (req, res) => {
    const me = req.user.id;
    const rows = await Message.aggregate([
      {
        $match: {
          $expr: {
            $or: [
              { $eq: [{ $toString: "$senderId" }, me] },
              { $eq: [{ $toString: "$receiverId" }, me] }
            ]
          }
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          senderStr: { $toString: "$senderId" },
          receiverStr: { $toString: "$receiverId" }
        }
      },
      {
        $addFields: {
          otherUserId: {
            $cond: [{ $eq: ["$senderStr", me] }, "$receiverStr", "$senderStr"]
          },
          isUnread: {
            $cond: [
              { $and: [{ $eq: ["$receiverStr", me] }, { $eq: ["$isRead", false] }] },
              1,
              0
            ]
          }
        }
      },
      {
        $group: {
          _id: { listingId: "$listingId", otherUserId: "$otherUserId" },
          lastMessage: { $first: "$content" },
          lastAt: { $first: "$createdAt" },
          unreadCount: { $sum: "$isUnread" }
        }
      },
      { $sort: { lastAt: -1 } },
      { $limit: 50 },
      {
        $lookup: {
          from: "listings",
          localField: "_id.listingId",
          foreignField: "_id",
          as: "listing"
        }
      },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "users",
          let: { uid: "$_id.otherUserId" },
          pipeline: [
            { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$uid"] } } },
            { $project: { name: 1, businessName: 1, image: 1, profileImage: 1 } }
          ],
          as: "otherUser"
        }
      },
      { $unwind: { path: "$otherUser", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          listingId: "$_id.listingId",
          otherUserId: "$_id.otherUserId",
          lastMessage: 1,
          lastAt: 1,
          unreadCount: 1,
          listing: {
            _id: "$listing._id",
            title: "$listing.title",
            price: "$listing.price",
            images: "$listing.images"
          },
          otherUser: {
            _id: "$otherUser._id",
            name: "$otherUser.name",
            businessName: "$otherUser.businessName",
            image: "$otherUser.image",
            profileImage: "$otherUser.profileImage"
          }
        }
      }
    ]);
    ok(res, rows);
  })
);
messageRouter.get(
  "/:listingId/:otherUserId",
  asyncHandler(async (req, res) => {
    const { listingId, otherUserId } = req.params;
    if (!mongoose11.isValidObjectId(listingId) || !otherUserId?.trim()) {
      throw ApiError.badRequest("Invalid conversation identifier");
    }
    const me = req.user.id;
    const messages = await Message.find({
      listingId,
      $or: [
        { senderId: me, receiverId: otherUserId },
        { senderId: otherUserId, receiverId: me }
      ]
    }).sort({ createdAt: 1 }).limit(200).lean();
    await Message.updateMany(
      { listingId, senderId: otherUserId, receiverId: me, isRead: false },
      { $set: { isRead: true } }
    );
    ok(res, messages);
  })
);
messageRouter.post(
  "/",
  validateBody(sendSchema),
  asyncHandler(async (req, res) => {
    const { listingId, receiverId, content } = req.body;
    if (!mongoose11.isValidObjectId(listingId) || !receiverId.trim()) {
      throw ApiError.badRequest("Invalid listing or recipient");
    }
    if (receiverId === req.user.id) {
      throw ApiError.badRequest("You cannot message yourself");
    }
    const [listing, receiver] = await Promise.all([
      Listing.findById(listingId).select("title sellerId").lean(),
      User.findById(receiverId).select("name role").lean()
    ]);
    if (!listing) throw ApiError.notFound("Listing not found");
    if (!receiver) throw ApiError.notFound("Recipient not found");
    const msg = await Message.create({
      listingId,
      senderId: req.user.id,
      receiverId,
      content
    });
    await notify({
      userId: receiverId,
      title: "New message",
      message: `${req.user.name} sent a message about "${listing.title}"`,
      type: "message",
      link: receiver.role === "seller" ? "/dashboard/seller/messages" : "/dashboard/user/messages"
    });
    ok(res, msg, 201);
  })
);

// src/middleware/error.ts
import { ZodError } from "zod";
function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}
function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...err.details !== void 0 ? { details: err.details } : {}
    });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      details: err.issues.map((i) => ({ field: i.path.join("."), message: i.message }))
    });
  }
  const anyErr = err;
  if (anyErr?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ success: false, message: `File is larger than ${env.MAX_UPLOAD_MB}MB` });
  }
  if (anyErr?.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid resource ID" });
  }
  console.error("Unhandled API error:", err);
  return res.status(500).json({
    success: false,
    message: env.NODE_ENV === "production" ? "Something went wrong on the server" : anyErr?.message ?? "Server error"
  });
}

// src/core/app.ts
function createApp(app2) {
  app2.set("trust proxy", 1);
  if (envError) {
    app2.use((_req, res) => {
      res.status(500).json({ success: false, message: envError });
    });
    return app2;
  }
  app2.use((_req, _res, next) => {
    connectDB().then(() => next(), next);
  });
  app2.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false
    })
  );
  const localClient = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(env.CLIENT_URL);
  const isLocalOrigin = (origin) => {
    try {
      const { protocol, hostname: host } = new URL(origin);
      if (protocol !== "http:" && protocol !== "https:") return false;
      if (host === "localhost" || host.endsWith(".local") || !host.includes(".")) return true;
      return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    } catch {
      return false;
    }
  };
  app2.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || origin === env.CLIENT_URL || origin === env.SERVER_URL) {
          return callback(null, true);
        }
        if (localClient && isLocalOrigin(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"]
    })
  );
  app2.use("/api/payments/webhook", express.raw({ type: "*/*" }), stripeWebhook);
  app2.use(express.json({ limit: "2mb" }));
  app2.use(express.urlencoded({ extended: true }));
  app2.use(cookieParser());
  app2.use(compression());
  app2.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, message: "Too many requests, please try again shortly." }
    })
  );
  app2.use(
    "/uploads",
    express.static(UPLOAD_DIR, {
      maxAge: "7d",
      fallthrough: false
    })
  );
  app2.use("/api", publicRouter);
  app2.use("/api/users", userRouter);
  app2.use("/api/seller", sellerRouter);
  app2.use("/api/admin", adminRouter);
  app2.use("/api/payments", paymentRouter);
  app2.use("/api/ai", aiRouter);
  app2.use("/api/uploads", uploadRouter);
  app2.use("/api/messages", messageRouter);
  app2.get("/", (_req, res) => {
    res.json({
      service: "Bechedaw.com API",
      version: "1.0.0",
      docs: "See README.md",
      health: "/api/health"
    });
  });
  app2.use(notFoundHandler);
  app2.use(errorHandler);
  return app2;
}

// src/server.ts
var app = createApp(express2());
var server_default = app;
var serverless = Boolean(process.env.VERCEL);
async function bootstrap() {
  if (serverless) {
    console.log(
      `\u{1F6CD}\uFE0F  Bechedaw.com API ready (serverless) \u2014 payment: ${paymentMode}, AI: ${env.GEMINI_API_KEY ? `Gemini (${env.GEMINI_MODEL})` : "offline fallback"}`
    );
    return;
  }
  await connectDB();
  const server = app.listen(env.PORT, () => {
    console.log(`
\u250C\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2510
\u2502  \u{1F6CD}\uFE0F  Bechedaw.com API server                     \u2502
\u2502  \u2022 http://localhost:${env.PORT}                     \u2502
\u2502  \u2022 CORS allowed: ${env.CLIENT_URL.padEnd(32)}\u2502
\u2502  \u2022 Payment mode: ${paymentMode.padEnd(31)}\u2502
\u2502  \u2022 AI: ${(env.GEMINI_API_KEY ? `Gemini configured (${env.GEMINI_MODEL})` : "offline fallback (no API key)").padEnd(39)}\u2502
\u2514\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2518`);
  });
  const shutdown = async (signal) => {
    console.log(`
${signal} received, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 1e4).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (err) => {
    console.error("Unhandled rejection:", err);
  });
}
bootstrap().catch((err) => {
  console.error("\u274C Failed to start server:", err);
  if (serverless) return;
  process.exit(1);
});
export {
  server_default as default
};
