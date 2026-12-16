import type { Request } from "express";
import { Listing } from "../models/Listing";

export type ListingQuery = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string;
  location?: string;
  sort?: string;
  page?: number;
  limit?: number;
  featured?: string;
  sellerId?: string;
  status?: string;
  minViews?: number;
};

export type ParsedListingQuery = {
  filter: Record<string, any>;
  page: number;
  limit: number;
  sort: Record<string, 1 | -1>;
};

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Builds a MongoDB query (filter + sort + pagination) from request query params.
 * All search / filter / sort / pagination work happens inside MongoDB, never
 * on already-fetched frontend data.
 */
export function parseListingQuery(req: Request, defaultStatus: string[] = ["approved"]): ParsedListingQuery {
  const p = req.query as Record<string, string | undefined>;
  const filter: Record<string, unknown> = {};

  // Status handling
  if (p.status === "any") {
    // admin view - no status restriction
  } else if (p.status) {
    filter.status = p.status;
  } else if (defaultStatus.length) {
    filter.status = { $in: defaultStatus };
  }

  // Free-text search over title + description (MongoDB text operator)
  const q = p.q?.trim();
  if (q) {
    filter.$or = [
      { title: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      { description: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
    ];
  }

  if (p.category) filter.categoryId = p.category;

  const min = num(p.minPrice);
  const max = num(p.maxPrice);
  if (min !== undefined || max !== undefined) {
    filter.price = {};
    if (min !== undefined) (filter.price as Record<string, number>).$gte = min;
    if (max !== undefined) (filter.price as Record<string, number>).$lte = max;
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

  const sorts: Record<string, Record<string, 1 | -1>> = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    popular: { views: -1 },
    featured: { isFeatured: -1, createdAt: -1 },
  };
  const sort = sorts[p.sort ?? "newest"] ?? sorts.newest;

  const page = Math.max(1, num(p.page) ?? 1);
  const limit = Math.min(48, Math.max(1, num(p.limit) ?? 12));

  return { filter: filter as ParsedListingQuery["filter"], page, limit, sort };
}
