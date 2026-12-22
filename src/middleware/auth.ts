import type { Request, Response, NextFunction } from "express";
import { ApiError, asyncHandler } from "../lib/api";
import { verifyToken, type AuthUserPayload } from "../lib/jwt";
import { User } from "../models/User";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthUserPayload;
      user?: {
        id: string;
        email: string;
        role: "admin" | "user" | "seller";
        sellerStatus?: string | null;
        name: string;
        image?: string;
        isBanned?: boolean;
      };
    }
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return null;
}

/** Requires a valid BetterAuth JWT. Also loads the fresh user record from MongoDB. */
export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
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
    role: user.role as "admin" | "user" | "seller",
    sellerStatus: user.sellerStatus,
    name: user.name,
    image: user.image,
    isBanned: user.isBanned,
  };
  next();
});

/** Requires authentication for users who are allowed to act at all. */
export const requireActiveUser = [
  requireAuth,
  (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.role === "seller" && req.user.sellerStatus === "rejected") {
      throw ApiError.forbidden("Your seller application was rejected. Contact support to continue.");
    }
    next();
  },
];

/** Role gate: requireRole("admin"), requireRole("seller", "admin") ... */
export const requireRole = (...roles: Array<"admin" | "user" | "seller">) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden(`This area is restricted to: ${roles.join(", ")}`));
    }
    next();
  };
};

/** Seller-only gate: the account must exist, be approved and not banned. */
export const requireApprovedSeller = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.role !== "seller") {
    return next(ApiError.forbidden("A verified seller account is required for this action"));
  }
  if (req.user.sellerStatus !== "approved") {
    return next(
      ApiError.forbidden(
        req.user.sellerStatus === "pending"
          ? "Your seller account is awaiting admin approval"
          : "Your seller account is not active"
      )
    );
  }
  next();
};

/** Optional auth: attaches req.user when a valid token is present, never fails. */
export const optionalAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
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
          role: user.role as "admin" | "user" | "seller",
          sellerStatus: user.sellerStatus,
          name: user.name,
          image: user.image,
          isBanned: user.isBanned,
        };
      }
    } catch {
      /* ignore invalid tokens on optional routes */
    }
  }
  next();
});
