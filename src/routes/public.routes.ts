import { Router } from "express";
import { z } from "zod";
import { Category } from "../models/Category";
import { Listing } from "../models/Listing";
import { Review } from "../models/Review";
import { SellerApplication } from "../models/SellerApplication";
import { User } from "../models/User";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { parseListingQuery } from "../services/listingQuery";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";

export const publicRouter = Router();

/* GET /api/health - deployment smoke test */
publicRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    ok(res, {
      status: "ok",
      service: "bechedaw-api",
      time: new Date().toISOString(),
      db: "connected",
    });
  })
);

/* GET /api/categories - active categories with live listing counts */
publicRouter.get(
  "/categories",
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.all === "true";
    const categories = await Category.find(includeInactive ? {} : { isActive: true })
      .sort({ order: 1, name: 1 })
      .lean();

    const counts = await Listing.aggregate([
      { $match: { status: { $in: ["approved", "active", "sold"] } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c.count]));

    ok(
      res,
      categories.map((c) => ({ ...c, listingCount: map.get(String(c._id)) ?? 0 }))
    );
  })
);

/* GET /api/listings - advanced search, filtering, sorting, pagination (MongoDB-side) */
publicRouter.get(
  "/listings",
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req);
    const [items, total] = await Promise.all([
      Listing.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("categoryId", "name slug image")
        .lean(),
      Listing.countDocuments(filter),
    ]);

    // Batch-load seller public info + review score for the page of results
    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const [sellers, ratingAgg] = await Promise.all([
      User.find({ _id: { $in: sellerIds } })
        .select("name image role sellerStatus address")
        .lean(),
      Review.aggregate([
        { $match: { sellerId: { $in: sellerIds }, isHidden: false } },
        { $group: { _id: "$sellerId", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
      ]),
    ]);
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    const ratingMap = new Map(ratingAgg.map((r) => [r._id, r]));

    const data = items.map((listing) => {
      const seller = sellerMap.get(String(listing.sellerId));
      const rating = ratingMap.get(String(listing.sellerId));
      return {
        ...listing,
        seller: seller
          ? {
              id: String(seller._id),
              name: seller.name,
              image: seller.image,
              location: seller.address,
              rating: rating ? Math.round(rating.avg * 10) / 10 : null,
              reviewCount: rating?.count ?? 0,
            }
          : null,
      };
    });

    ok(res, {
      items: data,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      limit,
    });
  })
);

/* GET /api/listings/featured - dynamic featured section on the home page */
publicRouter.get(
  "/listings/featured",
  asyncHandler(async (_req, res) => {
    const items = await Listing.find({ isFeatured: true, status: { $in: ["approved", "active"] } })
      .sort({ createdAt: -1 })
      .limit(8)
      .populate("categoryId", "name slug image")
      .lean();

    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } })
      .select("name image address")
      .lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));

    ok(
      res,
      items.map((l) => ({
        ...l,
        seller: sellerMap.get(String(l.sellerId))
          ? {
              id: String(sellerMap.get(String(l.sellerId))!._id),
              name: sellerMap.get(String(l.sellerId))!.name,
              image: sellerMap.get(String(l.sellerId))!.image,
              location: sellerMap.get(String(l.sellerId))!.address,
            }
          : null,
      }))
    );
  })
);

/* GET /api/listings/:id - listing detail (+ view counter) */
publicRouter.get(
  "/listings/:id",
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id)
      .populate("categoryId", "name slug image description")
      .lean();
    if (!listing) throw ApiError.notFound("Listing not found");

    const isOwner = req.user?.id === String(listing.sellerId);
    const isAdmin = req.user?.role === "admin";
    if (listing.status !== "approved" && listing.status !== "active" && !isOwner && !isAdmin) {
      throw ApiError.notFound("Listing is not available");
    }

    await Listing.updateOne({ _id: listing._id }, { $inc: { views: 1 } });

    const [seller, reviews, sellerListings] = await Promise.all([
      User.findById(listing.sellerId).select("name image address businessName createdAt").lean(),
      Review.find({ sellerId: String(listing.sellerId), isHidden: false })
        .sort({ createdAt: -1 })
        .limit(20)
        .populate("reviewerId", "name image")
        .lean(),
      Listing.find({
        sellerId: String(listing.sellerId),
        status: { $in: ["approved", "active"] },
        _id: { $ne: listing._id },
      })
        .limit(4)
        .lean(),
    ]);

    const agg = await Review.aggregate([
      { $match: { sellerId: String(listing.sellerId), isHidden: false } },
      { $group: { _id: "$sellerId", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);

    ok(res, {
      ...listing,
      views: listing.views + 1,
      seller: seller
        ? {
            id: String(seller._id),
            name: seller.name,
            image: seller.image,
            location: seller.address,
            businessName: seller.businessName,
            memberSince: seller.createdAt,
            rating: agg[0] ? Math.round(agg[0].avg * 10) / 10 : null,
            reviewCount: agg[0]?.count ?? 0,
          }
        : null,
      reviews,
      moreFromSeller: sellerListings,
    });
  })
);

/* GET /api/reviews/public - testimonials for the home page */
publicRouter.get(
  "/reviews/public",
  asyncHandler(async (_req, res) => {
    const reviews = await Review.find({ isHidden: false, comment: { $ne: "" } })
      .sort({ createdAt: -1 })
      .limit(12)
      .populate("reviewerId", "name image")
      .lean();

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
        seller: sellerMap.get(String(r.sellerId)) ?? null,
      }))
    );
  })
);

/* GET /api/stats/home - small aggregate counters for the hero section */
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
        { $group: { _id: null, revenue: { $sum: "$amount" } } },
      ]),
    ]);
    ok(res, {
      listings,
      users,
      sellers,
      orders,
      revenue: paidOrders[0]?.revenue ?? 0,
    });
  })
);

/* GET /api/users/me - current profile snapshot (used after refresh) */
publicRouter.get(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user!.id)
      .select("-password")
      .lean();
    if (!user) throw ApiError.notFound("User not found");

    const [pendingApp, wishlistCount] = await Promise.all([
      SellerApplication.findOne({ userId: user._id, status: "pending" }).lean(),
      Promise.resolve(user.wishlist?.length ?? 0),
    ]);

    ok(res, {
      ...user,
      hasPendingApplication: !!pendingApp,
      wishlistCount,
    });
  })
);

/* Contact endpoint (used by /contact page) */
const contactSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  email: z.string().trim().email("Valid email is required"),
  topic: z.string().trim().max(100).optional().default("General question"),
  message: z.string().trim().min(5, "Message must be at least 5 characters").max(2000),
});

publicRouter.get("/contact", (_req, res) => {
  ok(res, {
    service: "Bechedaw.com Contact API",
    email: "support@bechedaw.com",
    message: "Send a POST request to /api/contact with name, email, topic, and message.",
  });
});

publicRouter.post(
  "/contact",
  validateBody(contactSchema),
  asyncHandler(async (req, res) => {
    ok(res, { received: true, at: new Date().toISOString(), topic: req.body.topic }, 201);
  })
);
