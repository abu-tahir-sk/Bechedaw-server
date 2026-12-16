import { Router } from "express";
import { z } from "zod";
import { User } from "../models/User";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Review } from "../models/Review";
import { Listing } from "../models/Listing";
import { Notification } from "../models/Notification";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth, requireActiveUser } from "../middleware/auth";
import { validateBody } from "../middleware/validate";

export const userRouter = Router();
userRouter.use(requireAuth);

/* ----------------------------- Profile ----------------------------- */

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(200).optional(),
  image: z.string().trim().max(500).optional(),
  businessName: z.string().trim().max(120).optional(),
  businessDescription: z.string().trim().max(1000).optional(),
});

userRouter.patch(
  "/me",
  validateBody(profileSchema),
  asyncHandler(async (req, res) => {
    const updates = req.body as Record<string, string>;
    // Non-sellers may not set business fields.
    if (req.user!.role !== "seller") {
      delete updates.businessName;
      delete updates.businessDescription;
    }
    const user = await User.findByIdAndUpdate(req.user!.id, updates, {
      new: true,
      runValidators: true,
    }).select("-password");
    if (!user) throw ApiError.notFound("User not found");
    ok(res, user);
  })
);

/* --------------------------- Buyer stats --------------------------- */

userRouter.get(
  "/stats",
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [orderAgg, wishlist, recentOrders, recentReviews, reviewAgg] = await Promise.all([
      Order.aggregate([
        { $match: { buyerId: userId, paymentStatus: "paid" } },
        { $group: { _id: null, total: { $sum: 1 }, spent: { $sum: "$amount" } } },
      ]),
      User.findById(userId).select("wishlist").lean(),
      Order.find({ buyerId: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Review.find({ reviewerId: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Review.countDocuments({ reviewerId: userId }),
    ]);

    const pending = await Order.countDocuments({ buyerId: userId, status: { $in: ["pending", "confirmed", "shipped"] } });

    ok(res, {
      totalOrders: orderAgg[0]?.total ?? 0,
      totalSpent: orderAgg[0]?.spent ?? 0,
      pendingOrders: pending,
      wishlistCount: wishlist?.wishlist?.length ?? 0,
      reviewCount: reviewAgg,
      recentOrders,
      recentReviews,
    });
  })
);

/* ----------------------------- Wishlist ---------------------------- */

userRouter.get(
  "/wishlist",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user!.id).select("wishlist").lean();
    const ids = user?.wishlist ?? [];
    const listings = await Listing.find({ _id: { $in: ids } })
      .populate("categoryId", "name slug")
      .lean();
    ok(res, listings);
  })
);

userRouter.post(
  "/wishlist/:listingId",
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.listingId).select("_id").lean();
    if (!listing) throw ApiError.notFound("Listing not found");

    const user = await User.findById(req.user!.id).select("wishlist").lean();
    const has = (user?.wishlist ?? []).includes(req.params.listingId);
    const updated = await User.findByIdAndUpdate(
      req.user!.id,
      has ? { $pull: { wishlist: req.params.listingId } } : { $addToSet: { wishlist: req.params.listingId } },
      { new: true }
    ).select("wishlist");

    ok(res, { wishlist: updated?.wishlist ?? [], saved: !has });
  })
);

/* --------------------------- Notifications -------------------------- */

userRouter.get(
  "/notifications",
  asyncHandler(async (req, res) => {
    const items = await Notification.find({ userId: req.user!.id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    const unread = await Notification.countDocuments({ userId: req.user!.id, isRead: false });
    ok(res, { items, unread });
  })
);

userRouter.post(
  "/notifications/read-all",
  asyncHandler(async (req, res) => {
    await Notification.updateMany({ userId: req.user!.id, isRead: false }, { isRead: true });
    ok(res, { success: true });
  })
);

userRouter.patch(
  "/notifications/:id/read",
  asyncHandler(async (req, res) => {
    await Notification.updateOne(
      { _id: req.params.id, userId: req.user!.id },
      { isRead: true }
    );
    ok(res, { success: true });
  })
);

/* ------------------------------ Orders ----------------------------- */

userRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const filter: Record<string, unknown> = { buyerId: req.user!.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;

    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({ path: "listingId", select: "title images price condition status" })
        .lean(),
      Order.countDocuments(filter),
    ]);

    const sellerIds = [...new Set(items.map((o) => String(o.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } })
      .select("name image businessName")
      .lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));

    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String(o.listingId?._id ?? o.listingId),
        seller: sellerMap.get(String(o.sellerId)) ?? null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

userRouter.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id)
      .populate({ path: "listingId", select: "title images price condition description location status categoryId" })
      .lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id && req.user!.role !== "admin") {
      throw ApiError.forbidden("You are not allowed to view this order");
    }

    const [seller, payment, review] = await Promise.all([
      User.findById(order.sellerId).select("name image businessName address").lean(),
      Payment.findOne({ orderId: order._id, status: "paid" }).lean(),
      Review.findOne({ orderId: order._id }).lean(),
    ]);

    ok(res, {
      ...order,
      listing: order.listingId,
      listingId: String((order.listingId as any)?._id ?? order.listingId),
      seller,
      payment,
      review,
      canReview: order.status === "delivered" && !review,
      canMarkDelivered: order.status === "shipped",
    });
  })
);

const addressSchema = z.object({
  listingId: z.string().min(1, "Listing is required"),
  fullName: z.string().trim().min(2, "Full name is required"),
  phone: z.string().trim().min(6, "A valid phone number is required"),
  line1: z.string().trim().min(3, "Address line is required"),
  city: z.string().trim().min(2, "City is required"),
  postalCode: z.string().trim().max(12).optional().default(""),
  note: z.string().trim().max(300).optional().default(""),
});

userRouter.post(
  "/orders",
  ...requireActiveUser,
  validateBody(addressSchema),
  asyncHandler(async (req, res) => {
    const { listingId } = req.body as { listingId?: string };
    if (!listingId) throw ApiError.badRequest("listingId is required");

    const listing = await Listing.findById(listingId).lean();
    if (!listing) throw ApiError.notFound("Listing not found");
    if (!["approved", "active"].includes(listing.status)) {
      throw ApiError.badRequest("This listing is not available for purchase");
    }
    if (String(listing.sellerId) === req.user!.id) {
      throw ApiError.badRequest("You cannot buy your own listing");
    }

    const seller = await User.findById(listing.sellerId).lean();
    if (!seller || seller.isBanned || (seller.role === "seller" && seller.sellerStatus !== "approved")) {
      throw ApiError.badRequest("The seller for this listing is not active");
    }

    const existing = await Order.findOne({
      buyerId: req.user!.id,
      listingId: listing._id,
      paymentStatus: { $in: ["unpaid", "paid"] },
      status: { $nin: ["cancelled", "refunded"] },
    }).lean();
    if (existing) {
      throw ApiError.conflict("You already have an order for this listing", { orderId: String(existing._id) });
    }

    const { listingId: _drop, ...shippingAddress } = req.body;

    const order = await Order.create({
      buyerId: req.user!.id,
      sellerId: String(listing.sellerId),
      listingId: listing._id,
      amount: listing.price,
      status: "pending",
      paymentStatus: "unpaid",
      shippingAddress,
      timeline: [{ status: "pending", at: new Date(), note: "Order created, awaiting payment" }],
    });

    ok(res, order, 201);
  })
);

userRouter.post(
  "/orders/:id/deliver",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id) throw ApiError.forbidden("Not your order");
    if (order.status !== "shipped") throw ApiError.badRequest("Order has not been shipped yet");
    if (order.paymentStatus !== "paid") throw ApiError.badRequest("Order is not paid");

    order.status = "delivered";
    order.timeline.push({ status: "delivered", at: new Date(), note: "Buyer confirmed delivery" } as any);
    await order.save();

    ok(res, order);
  })
);

userRouter.post(
  "/orders/:id/cancel",
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id && req.user!.role !== "admin") {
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
    order.timeline.push({ status: "cancelled", at: new Date(), note: order.cancelReason } as any);
    await order.save();

    ok(res, order);
  })
);

/* ------------------------------ Reviews ---------------------------- */

userRouter.get(
  "/reviews",
  asyncHandler(async (req, res) => {
    const items = await Review.find({ reviewerId: req.user!.id })
      .sort({ createdAt: -1 })
      .populate("listingId", "title images")
      .lean();
    ok(res, items);
  })
);

const reviewSchema = z.object({
  orderId: z.string().min(1),
  rating: z.coerce.number().int().min(1, "Rating must be 1-5").max(5, "Rating must be 1-5"),
  comment: z.string().trim().max(1000).optional().default(""),
});

userRouter.post(
  "/reviews",
  validateBody(reviewSchema),
  asyncHandler(async (req, res) => {
    const { orderId, rating, comment } = req.body;

    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id) throw ApiError.forbidden("You can only review your own orders");
    if (order.status !== "delivered") throw ApiError.badRequest("Reviews are only allowed for delivered orders");

    const exists = await Review.findOne({ orderId }).lean();
    if (exists) throw ApiError.conflict("You have already reviewed this order");

    const review = await Review.create({
      orderId: order._id,
      reviewerId: req.user!.id,
      sellerId: String(order.sellerId),
      listingId: order.listingId,
      rating,
      comment,
    });

    ok(res, review, 201);
  })
);
