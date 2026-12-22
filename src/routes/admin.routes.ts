import { Router } from "express";
import { z } from "zod";
import { User } from "../models/User";
import { Category } from "../models/Category";
import { Listing } from "../models/Listing";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Review } from "../models/Review";
import { SellerApplication } from "../models/SellerApplication";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth, requireRole } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { notify } from "../lib/notify";
import { parseListingQuery } from "../services/listingQuery";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/* ====================== Dashboard statistics ======================== */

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
      bannedUsers,
    ] = await Promise.all([
      User.countDocuments({ role: { $in: ["user", "seller"] } }),
      User.countDocuments({ role: "seller" }),
      User.countDocuments({ role: "seller", sellerStatus: "pending" }),
      Listing.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Order.countDocuments({}),
      Order.aggregate([
        { $match: { paymentStatus: "paid" } },
        { $group: { _id: null, revenue: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]),
      Payment.aggregate([
        { $match: { status: "paid" } },
        { $group: { _id: "$method", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
      SellerApplication.countDocuments({ status: "pending" }),
      Listing.aggregate([
        { $match: { status: { $in: ["approved", "active", "sold"] } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
        { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $project: { count: 1, name: "$category.name", image: "$category.image" } },
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 365 * 864e5) } } },
        {
          $group: {
            _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
            orders: { $sum: 1 },
            revenue: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] } },
          },
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      Order.find().sort({ createdAt: -1 }).limit(6).populate("listingId", "title").lean(),
      Category.aggregate([{ $group: { _id: null, count: { $sum: 1 } } }]),
      User.countDocuments({ isBanned: true }),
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
        bannedUsers,
      },
      paymentsByMethod: paymentAgg,
      topCategories,
      monthlyOrders,
      recentOrders,
    });
  })
);

/* Monthly listing + order trends for the admin charts */
adminRouter.get(
  "/trends",
  asyncHandler(async (_req, res) => {
    const since = new Date(Date.now() - 365 * 864e5);
    const [listingTrends, orderTrends, applicationTrends] = await Promise.all([
      Listing.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      SellerApplication.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" }, status: "$status" },
            count: { $sum: 1 },
          },
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
    ]);

    ok(res, { listingTrends, orderTrends, applicationTrends });
  })
);

/* ============================== Users =============================== */

adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter: Record<string, unknown> = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.banned === "true") filter.isBanned = true;
    if (req.query.banned === "false") filter.isBanned = false;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ name: rx }, { email: rx }];
    }

    const [items, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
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
      Order.find({ $or: [{ buyerId: user._id }, { sellerId: user._id }] })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      Listing.find({ sellerId: user._id }).sort({ createdAt: -1 }).limit(10).lean(),
      Review.find({ sellerId: user._id }).sort({ createdAt: -1 }).limit(10).lean(),
      SellerApplication.findOne({ userId: user._id }).sort({ createdAt: -1 }).lean(),
    ]);
    ok(res, { user, orders, listings, reviews, application });
  })
);

adminRouter.patch(
  "/users/:id",
  validateBody(
    z.object({
      isBanned: z.boolean().optional(),
      role: z.enum(["admin", "user", "seller"]).optional(),
      sellerStatus: z.enum(["pending", "approved", "rejected"]).optional(),
      action: z.enum(["ban", "unban", "promote", "demote"]).optional(),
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
      user.sellerStatus = undefined as any;
      user.businessName = "";
    }

    if (typeof rest.isBanned === "boolean") user.isBanned = rest.isBanned;
    if (rest.role) user.role = rest.role;
    if (rest.sellerStatus) user.sellerStatus = rest.sellerStatus as any;

    await user.save();

    await notify({
      userId: String(user._id),
      type: "account",
      title: user.isBanned ? "Account suspended" : "Account updated",
      message: user.isBanned
        ? "Your account has been suspended by the Bechedaw administration."
        : "Your account settings were updated by the Bechedaw administration.",
      link: "/dashboard",
    });

    const safe = user.toObject() as any;
    delete safe.password;
    ok(res, safe);
  })
);

adminRouter.get(
  "/users/:id/orders",
  asyncHandler(async (req, res) => {
    const orders = await Order.find({
      $or: [{ buyerId: req.params.id }, { sellerId: req.params.id }],
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("listingId", "title images price")
      .lean();
    ok(res, orders);
  })
);

/* ========================= Seller review =========================== */

adminRouter.get(
  "/sellers",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter: Record<string, unknown> = { role: "seller" };
    if (req.query.sellerStatus) filter.sellerStatus = req.query.sellerStatus;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ name: rx }, { email: rx }, { businessName: rx }];
    }

    const [items, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const sellerIds = items.map((u) => String(u._id));
    const [listingAgg, orderAgg] = await Promise.all([
      Listing.aggregate([
        { $match: { sellerId: { $in: sellerIds } } },
        { $group: { _id: "$sellerId", count: { $sum: 1 }, views: { $sum: "$views" } } },
      ]),
      Order.aggregate([
        { $match: { sellerId: { $in: sellerIds }, paymentStatus: "paid" } },
        { $group: { _id: "$sellerId", orders: { $sum: 1 }, revenue: { $sum: "$amount" } } },
      ]),
    ]);
    const lMap = new Map(listingAgg.map((a) => [String(a._id), a]));
    const oMap = new Map(orderAgg.map((a) => [String(a._id), a]));

    ok(res, {
      items: items.map((u) => ({
        ...u,
        listingCount: lMap.get(String(u._id))?.count ?? 0,
        viewCount: lMap.get(String(u._id))?.views ?? 0,
        orderCount: oMap.get(String(u._id))?.orders ?? 0,
        revenue: oMap.get(String(u._id))?.revenue ?? 0,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

adminRouter.get(
  "/seller-applications",
  asyncHandler(async (req, res) => {
    const status = String(req.query.status ?? "pending");
    const filter: Record<string, unknown> = status === "all" ? {} : { status };
    const [items, total, counts] = await Promise.all([
      SellerApplication.find(filter)
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      SellerApplication.countDocuments(filter),
      SellerApplication.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);

    const userIds = items.map((a) => a.userId);
    const users = await User.find({ _id: { $in: userIds } })
      .select("name email image phone address role sellerStatus")
      .lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));

    ok(res, {
      items: items.map((a) => ({ ...a, user: uMap.get(String(a.userId)) ?? null })),
      total,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    });
  })
);

adminRouter.patch(
  "/seller-applications/:id",
  validateBody(
    z.object({
      decision: z.enum(["approved", "rejected"]),
      note: z.string().trim().max(500).optional().default(""),
    })
  ),
  asyncHandler(async (req, res) => {
    const application = await SellerApplication.findById(req.params.id);
    if (!application) throw ApiError.notFound("Application not found");
    if (application.status !== "pending") throw ApiError.conflict("Application was already reviewed");

    const { decision, note } = req.body;
    application.status = decision;
    application.reviewedBy = req.user!.id;
    application.reviewedAt = new Date();
    application.reviewNote = note;
    await application.save();

    if (decision === "approved") {
      await User.findByIdAndUpdate(application.userId, {
        role: "seller",
        sellerStatus: "approved",
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        ...(application.address ? { address: application.address } : {}),
      });
      await notify({
        userId: application.userId,
        type: "seller_application",
        title: "Seller application approved ✅",
        message: `Congratulations! "${application.businessName}" is now a verified Bechedaw seller.`,
        link: "/dashboard/seller",
      });
    } else {
      await User.findByIdAndUpdate(application.userId, {
        role: "user",
        sellerStatus: "rejected",
        businessName: "",
        businessDescription: "",
      });
      await notify({
        userId: application.userId,
        type: "seller_application",
        title: "Seller application rejected",
        message: note || "Your seller application was not approved. You can re-apply with updated details.",
        link: "/dashboard/user/become-seller",
      });
    }

    ok(res, application);
  })
);

/* ========================= Listing moderation ======================= */

adminRouter.get(
  "/listings",
  asyncHandler(async (req, res) => {
    const { filter, page, limit, sort } = parseListingQuery(req, [] as string[]);
    if (req.query.status && req.query.status !== "any") filter.status = req.query.status;

    const q = String(req.query.q ?? "").trim();
    if (q) {
      const rx = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      const matchedSellers = await User.find({
        $or: [{ name: rx }, { businessName: rx }, { email: rx }],
      })
        .select("_id")
        .lean();
      if (matchedSellers.length > 0 && Array.isArray(filter.$or)) {
        filter.$or.push({ sellerId: { $in: matchedSellers.map((s) => String(s._id)) } });
      }
    }

    const [items, total] = await Promise.all([
      Listing.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("categoryId", "name slug")
        .lean(),
      Listing.countDocuments(filter),
    ]);

    const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } })
      .select("name email businessName sellerStatus isBanned")
      .lean();
    const sMap = new Map(sellers.map((s) => [String(s._id), s]));

    ok(res, {
      items: items.map((l) => ({ ...l, seller: sMap.get(String(l.sellerId)) ?? null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

adminRouter.patch(
  "/listings/:id",
  validateBody(
    z.object({
      action: z.enum(["approve", "reject", "feature", "unfeature", "remove", "restore"]),
      reason: z.string().trim().max(300).optional().default(""),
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
        title: "Listing approved ✅",
        message: `"${listing.title}" is now live on the marketplace.`,
        link: `/listings/${listing._id}`,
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
        link: "/dashboard/seller/listings",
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

/* ========================== Categories ============================= */

const categorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(60),
  description: z.string().trim().max(400).optional().default(""),
  image: z.string().trim().max(500).optional().default(""),
  icon: z.string().trim().max(40).optional().default("Tag"),
  isActive: z.boolean().optional().default(true),
  order: z.coerce.number().optional().default(0),
});

adminRouter.post(
  "/categories",
  validateBody(categorySchema),
  asyncHandler(async (req, res) => {
    const exists = await Category.findOne({ slug: slugify(req.body.name) }).lean();
    if (exists) throw ApiError.conflict("A category with this name already exists");
    const category = await Category.create({ ...req.body, slug: slugify(req.body.name) });
    ok(res, category, 201);
  })
);

adminRouter.patch(
  "/categories/:id",
  validateBody(categorySchema.partial()),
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

/* =========================== Orders ================================ */

adminRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [{ _id: rx }, { buyerId: rx }, { sellerId: rx }];
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) (filter.createdAt as any).$gte = new Date(String(req.query.from));
      if (req.query.to) {
        const to = new Date(String(req.query.to));
        to.setHours(23, 59, 59, 999);
        (filter.createdAt as any).$lte = to;
      }
    }

    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("listingId", "title images price")
        .lean(),
      Order.countDocuments(filter),
    ]);

    const ids = [...new Set(items.flatMap((o) => [String(o.buyerId), String(o.sellerId)]))];
    const users = await User.find({ _id: { $in: ids } }).select("name email").lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));

    ok(res, {
      items: items.map((o) => ({
        ...o,
        listing: o.listingId,
        listingId: String((o.listingId as any)?._id ?? o.listingId),
        buyer: uMap.get(String(o.buyerId)) ?? null,
        seller: uMap.get(String(o.sellerId)) ?? null,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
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
      at: new Date(),
      note: "Refund issued by administrator",
    } as any);
    await order.save();

    await Payment.updateMany(
      { orderId: order._id, status: "paid" },
      { $set: { status: "refunded", gatewayResponse: { refundedAt: new Date().toISOString(), by: req.user!.id } } }
    );

    await Promise.all([
      notify({
        userId: String(order.buyerId),
        type: "payment_success",
        title: "Refund processed",
        message: `Your payment of ৳${order.amount.toLocaleString()} was refunded.`,
        link: `/dashboard/user/orders/${order._id}`,
      }),
      notify({
        userId: String(order.sellerId),
        type: "account",
        title: "Order refunded",
        message: `Order #${String(order._id).slice(-8).toUpperCase()} was refunded by the administration.`,
        link: "/dashboard/seller/sales",
      }),
    ]);

    ok(res, order);
  })
);

/* ========================= Transactions ============================ */

adminRouter.get(
  "/transactions",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.method) filter.method = req.query.method;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.transactionId = rx;
    }

    const [items, total, summary] = await Promise.all([
      Payment.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
    ]);

    const orderIds = items.map((p) => p.orderId);
    const orders = await Order.find({ _id: { $in: orderIds } }).select("buyerId sellerId listingId").lean();
    const oMap = new Map(orders.map((o) => [String(o._id), o]));
    const userIds = [
      ...new Set(orders.flatMap((o) => [String(o.buyerId), String(o.sellerId)])),
    ];
    const users = await User.find({ _id: { $in: userIds } }).select("name email").lean();
    const uMap = new Map(users.map((u) => [String(u._id), u]));

    ok(res, {
      items: items.map((p) => {
        const order = oMap.get(String(p.orderId));
        return {
          ...p,
          buyer: order ? (uMap.get(String(order.buyerId)) ?? null) : null,
          seller: order ? (uMap.get(String(order.sellerId)) ?? null) : null,
          orderId: String(p.orderId),
        };
      }),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      summary,
    });
  })
);

/* =========================== Reviews =============================== */

adminRouter.get(
  "/reviews",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Number(req.query.limit) || 15);
    const filter: Record<string, unknown> = {};
    if (req.query.hidden === "true") filter.isHidden = true;
    if (req.query.hidden === "false") filter.isHidden = false;
    if (req.query.rating) filter.rating = Number(req.query.rating);

    const [items, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("reviewerId", "name email image")
        .populate("listingId", "title images")
        .lean(),
      Review.countDocuments(filter),
    ]);

    const sellerIds = [...new Set(items.map((r) => String(r.sellerId)))];
    const sellers = await User.find({ _id: { $in: sellerIds } })
      .select("name businessName")
      .lean();
    const sMap = new Map(sellers.map((s) => [String(s._id), s]));

    ok(res, {
      items: items.map((r) => ({ ...r, seller: sMap.get(String(r.sellerId)) ?? null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

adminRouter.patch(
  "/reviews/:id",
  validateBody(z.object({ action: z.enum(["hide", "show", "delete"]) })),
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
