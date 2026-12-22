import { Router } from "express";
import { z } from "zod";
import { User } from "../models/User";
import { Listing } from "../models/Listing";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Review } from "../models/Review";
import { SellerApplication } from "../models/SellerApplication";
import { Category } from "../models/Category";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth, requireApprovedSeller } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { notify } from "../lib/notify";
import { parseListingQuery } from "../services/listingQuery";

export const sellerRouter = Router();
sellerRouter.use(requireAuth);

/* ===================== Become a Seller (upgrade) ===================== */

const applicationSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(120),
  businessDescription: z
    .string()
    .trim()
    .min(20, "Please describe your business in at least 20 characters")
    .max(1500),
  phone: z.string().trim().min(6, "A contact phone number is required").max(20),
  address: z.string().trim().min(3, "Business address is required").max(200),
  nidOrDocument: z.string().trim().max(500).optional().default(""),
});

sellerRouter.post(
  "/applications",
  validateBody(applicationSchema),
  asyncHandler(async (req, res) => {
    if (req.user!.role === "admin") throw ApiError.badRequest("Admin accounts cannot apply as sellers");
    if (req.user!.role === "seller" && req.user!.sellerStatus === "approved") {
      throw ApiError.conflict("You are already an approved seller");
    }

    const pending = await SellerApplication.findOne({ userId: req.user!.id, status: "pending" }).lean();
    if (pending) throw ApiError.conflict("You already have a pending application under review");

    // A previously rejected user may re-apply.
    await SellerApplication.updateMany(
      { userId: req.user!.id, status: "rejected" },
      { $set: { status: "rejected" } }
    );

    const application = await SellerApplication.create({
      ...req.body,
      userId: req.user!.id,
    });

    // Register as pending seller so the account can log in to a pending dashboard.
    await User.findByIdAndUpdate(req.user!.id, {
      role: "seller",
      sellerStatus: "pending",
      businessName: req.body.businessName,
      businessDescription: req.body.businessDescription,
    });

    ok(res, application, 201);
  })
);

sellerRouter.get(
  "/applications/me",
  asyncHandler(async (req, res) => {
    const application = await SellerApplication.findOne({ userId: req.user!.id })
      .sort({ createdAt: -1 })
      .lean();
    ok(res, application ?? null);
  })
);

/* ========================= Seller listings ========================== */

const listingSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters").max(140),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(5000),
  price: z.coerce.number().min(1, "Price must be greater than 0").max(100_000_000),
  categoryId: z.string().min(1, "Please choose a category"),
  condition: z.enum(["new", "like-new", "used", "refurbished"]),
  location: z.string().trim().min(2, "Location is required").max(120),
  images: z.array(z.string().trim().max(500)).min(1, "At least one image is required").max(6),
});

sellerRouter.get(
  "/listings",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req, [] as string[]);
    filter.sellerId = req.user!.id;
    if (!filter.status) delete filter.status;
    if (req.query.status && req.query.status !== "any") filter.status = req.query.status;

    const [items, total] = await Promise.all([
      Listing.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Listing.countDocuments(filter),
    ]);

    const byStatus = await Listing.aggregate([
      { $match: { sellerId: req.user!.id } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    ok(res, {
      items,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
    });
  })
);

sellerRouter.get(
  "/listings/:id",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.listingId ?? req.params.id).lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    if (String(listing.sellerId) !== req.user!.id) throw ApiError.forbidden("This listing belongs to another seller");
    ok(res, listing);
  })
);

sellerRouter.post(
  "/listings",
  requireApprovedSeller,
  validateBody(listingSchema),
  asyncHandler(async (req, res) => {
    const category = await Category.findById(req.body.categoryId).lean();
    if (!category || !category.isActive) throw ApiError.badRequest("Selected category does not exist");

    const listing = await Listing.create({
      ...req.body,
      sellerId: req.user!.id,
      status: "pending", // admin approval required before it goes public
      views: 0,
      isFeatured: false,
    });
    ok(res, listing, 201);
  })
);

sellerRouter.patch(
  "/listings/:id",
  requireApprovedSeller,
  validateBody(listingSchema.partial()),
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) throw ApiError.notFound("Listing not found");
    if (String(listing.sellerId) !== req.user!.id) throw ApiError.forbidden("Not your listing");

    if (req.body.categoryId) {
      const category = await Category.findById(req.body.categoryId).lean();
      if (!category) throw ApiError.badRequest("Selected category does not exist");
    }

    // Editing an already-approved listing sends it back to review.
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
    if (String(listing.sellerId) !== req.user!.id) throw ApiError.forbidden("Not your listing");

    const activeOrders = await Order.countDocuments({
      listingId: listing._id,
      status: { $in: ["pending", "confirmed", "shipped"] },
    });
    if (activeOrders > 0) {
      throw ApiError.conflict(
        "This listing has active orders. Cancel or complete them before deleting the listing."
      );
    }

    // Historical orders keep their snapshot; the listing document is removed.
    await listing.deleteOne();
    ok(res, { deleted: true });
  })
);

/* ======================= Seller dashboard data ======================= */

sellerRouter.get(
  "/stats",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const sellerId = req.user!.id;

    const [statusAgg, orderAgg, revenueAgg, pendingShipments, recentOrders, monthly, topCategories] =
      await Promise.all([
        Listing.aggregate([
          { $match: { sellerId } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ]),
        Order.aggregate([
          { $match: { sellerId, paymentStatus: "paid" } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ]),
        Order.aggregate([
          { $match: { sellerId, paymentStatus: "paid" } },
          { $group: { _id: null, revenue: { $sum: "$amount" }, orders: { $sum: 1 } } },
        ]),
        Order.countDocuments({ sellerId, status: "confirmed", paymentStatus: "paid" }),
        Order.find({ sellerId }).sort({ createdAt: -1 }).limit(5).lean(),
        Order.aggregate([
          { $match: { sellerId, paymentStatus: "paid", createdAt: { $gte: new Date(Date.now() - 180 * 864e5) } } },
          {
            $group: {
              _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
              orders: { $sum: 1 },
              revenue: { $sum: "$amount" },
            },
          },
          { $sort: { "_id.y": 1, "_id.m": 1 } },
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
              as: "category",
            },
          },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          { $project: { count: 1, name: "$category.name" } },
        ]),
      ]);

    const listings = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
    const orders = Object.fromEntries(orderAgg.map((s) => [s._id, s.count]));

    ok(res, {
      listings: {
        total: statusAgg.reduce((a, b) => a + b.count, 0),
        active: (listings.approved ?? 0) + (listings.active ?? 0),
        pending: listings.pending || 0,
        sold: listings.sold || 0,
        rejected: listings.rejected || 0,
      },
      orders: {
        total: orderAgg.reduce((a, b) => a + b.count, 0),
        ...orders,
      },
      revenue: revenueAgg[0]?.revenue ?? 0,
      pendingShipments,
      recentOrders,
      monthly,
      topCategories,
    });
  })
);

/* =========================== Seller sales =========================== */

sellerRouter.get(
  "/sales",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter: Record<string, unknown> = { sellerId: req.user!.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.q) {
      filter.$or = [
        { _id: { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      ];
    }

    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({ path: "listingId", select: "title images price" })
        .lean(),
      Order.countDocuments(filter),
    ]);

    const buyerIds = [...new Set(items.map((o) => String(o.buyerId)))];
    const buyers = await User.find({ _id: { $in: buyerIds } })
      .select("name email image phone")
      .lean();
    const buyerMap = new Map(buyers.map((b) => [String(b._id), b]));

    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String((o.listingId as any)?._id ?? o.listingId),
        buyer: buyerMap.get(String(o.buyerId)) ?? null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

/** Ship / deliver an order (seller side). */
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
    if (String(order.sellerId) !== req.user!.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus !== "paid") throw ApiError.badRequest("Order is not paid yet");

    const allowed: Record<string, string[]> = {
      confirmed: ["shipped", "cancelled"],
      shipped: ["delivered", "cancelled"],
    };
    if (!(allowed[order.status] ?? []).includes(next)) {
      throw ApiError.badRequest(`Cannot move an order from "${order.status}" to "${next}"`);
    }

    order.status = next as any;
    order.timeline.push({
      status: next,
      at: new Date(),
      note:
        next === "shipped"
          ? "Seller marked the order as shipped"
          : next === "delivered"
            ? "Seller marked the order as delivered"
            : "Order cancelled by seller",
    } as any);
    await order.save();

    await notify({
      userId: String(order.buyerId),
      type: next === "shipped" ? "order_shipped" : "order_delivered",
      title: `Order ${next}`,
      message: `Your order #${String(order._id).slice(-8).toUpperCase()} is now ${next}.`,
      link: `/dashboard/user/orders/${order._id}`,
    });

    ok(res, order);
  })
);

/* ====================== Seller own purchases ======================== */

sellerRouter.get(
  "/purchases",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter: Record<string, unknown> = { buyerId: req.user!.id };

    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({ path: "listingId", select: "title images price condition" })
        .lean(),
      Order.countDocuments(filter),
    ]);

    ok(res, {
      items: items.map((o) => ({ ...o, listing: o.listingId, listingId: String((o.listingId as any)?._id ?? o.listingId) })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

/* ===================== Payment history (seller) ===================== */

sellerRouter.get(
  "/payments",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ sellerId: req.user!.id }).select("_id").lean();
    const payments = await Payment.find({ orderId: { $in: orders.map((o) => o._id) } })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    ok(res, payments);
  })
);

/* ==================== Seller review summary ========================= */

sellerRouter.get(
  "/reviews",
  requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const items = await Review.find({ sellerId: req.user!.id, isHidden: false })
      .sort({ createdAt: -1 })
      .populate("reviewerId", "name image")
      .lean();
    const agg = await Review.aggregate([
      { $match: { sellerId: req.user!.id, isHidden: false } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    ok(res, {
      items,
      average: agg[0] ? Math.round(agg[0].avg * 100) / 100 : 0,
      count: agg[0]?.count ?? 0,
    });
  })
);
