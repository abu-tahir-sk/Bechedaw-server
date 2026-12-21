import { Router } from "express";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env, paymentMode } from "../config/env";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Listing } from "../models/Listing";
import { User } from "../models/User";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { notify } from "../lib/notify";

export const paymentRouter = Router();

const stripe = paymentMode === "stripe" ? new Stripe(env.STRIPE_SECRET_KEY) : null;

/**
 * Stripe Checkout only accepts absolute http(s) URLs and rejects the whole
 * session with "Not a valid URL" otherwise. Listing images are stored as
 * relative paths (e.g. "/images/products/x.jpg" served by the client app, or
 * "/uploads/x.jpg" served by this API), so resolve them to public URLs and
 * drop anything that is still not a valid absolute URL.
 */
function toPublicImageUrl(image: unknown): string | null {
  if (typeof image !== "string") return null;
  const raw = image.trim();
  if (!raw) return null;
  const candidate = raw.startsWith("/")
    ? `${raw.startsWith("/uploads/") ? env.SERVER_URL : env.CLIENT_URL}${raw}`
    : raw;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Shared fulfilment: verifies server-side and updates order+payment  */
/* ------------------------------------------------------------------ */
export async function completePayment(opts: {
  orderId: string;
  transactionId: string;
  method: "stripe" | "mock" | "sslcommerz";
  amount: number;
  gatewayResponse?: Record<string, unknown>;
}) {
  const order = await Order.findById(opts.orderId);
  if (!order) throw ApiError.notFound("Order not found");
  if (["cancelled", "refunded"].includes(order.status)) {
    throw ApiError.badRequest("This order was cancelled and cannot be paid");
  }
  if (order.paymentStatus === "paid") {
    throw ApiError.conflict("This order has already been paid for");
  }
  // The amount always comes from the database, never from the client.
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
    transactionId: opts.transactionId,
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
          paidAt: new Date(),
        },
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
      paidAt: new Date(),
    });
  }

  order.paymentStatus = "paid";
  order.status = "confirmed";
  order.timeline.push({
    status: "confirmed",
    at: new Date(),
    note: `Payment confirmed (${opts.method})`,
  } as any);
  await order.save();

  await Promise.all([
    notify({
      userId: String(order.buyerId),
      type: "payment_success",
      title: "Payment successful 🎉",
      message: `Your payment of ৳${order.amount.toLocaleString()} for order #${String(order._id)
        .slice(-8)
        .toUpperCase()} was successful.`,
      link: `/dashboard/user/orders/${order._id}`,
    }),
    notify({
      userId: String(order.sellerId),
      type: "order_placed",
      title: "New order received",
      message: `A paid order for ৳${order.amount.toLocaleString()} is waiting for you to ship.`,
      link: `/dashboard/seller/sales`,
    }),
  ]);

  return { order, payment: doc };
}

/* ------------------------------------------------------------------ */
/*  Create a checkout session (Stripe) or simulated gateway (mock)     */
/* ------------------------------------------------------------------ */
paymentRouter.post(
  "/checkout",
  requireAuth,
  validateBody(z.object({ orderId: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.body.orderId)
      .populate({ path: "listingId", select: "title images price" })
      .lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus === "paid") throw ApiError.conflict("Order is already paid");
    if (["cancelled", "refunded"].includes(order.status)) {
      throw ApiError.badRequest("This order can no longer be paid");
    }

    const alreadyPaid = await Payment.findOne({ orderId: order._id, status: "paid" }).lean();
    if (alreadyPaid) throw ApiError.conflict("This order already has a successful payment");

    // Re-use a still-open pending payment intent for idempotency.
    let payment = await Payment.findOne({ orderId: order._id, status: "pending" }).lean();
    if (!payment) {
      payment = await Payment.create({
        orderId: order._id,
        transactionId: `txn_${randomUUID().replace(/-/g, "")}`,
        amount: order.amount,
        method: paymentMode === "stripe" ? "stripe" : "mock",
        status: "pending",
        gatewayResponse: {},
      });
    }

    if (paymentMode === "stripe" && stripe) {
      const listing = order.listingId as any;
      const images = ((listing?.images ?? []) as unknown[])
        .map(toPublicImageUrl)
        .filter((u): u is string => Boolean(u))
        .slice(0, 8);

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
                ...(images.length ? { images } : {}),
              },
            },
          },
        ],
        metadata: { orderId: String(order._id), transactionId: payment.transactionId },
        client_reference_id: String(order._id),
        success_url: `${env.CLIENT_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}&orderId=${order._id}`,
        cancel_url: `${env.CLIENT_URL}/checkout/cancel?orderId=${order._id}`,
      });

      await Payment.updateOne(
        { _id: payment._id },
        { $set: { "gatewayResponse.sessionId": session.id } }
      );

      return ok(res, { mode: "stripe", url: session.url, transactionId: payment.transactionId });
    }

    // Simulated gateway (no Stripe keys configured) - keeps the flow testable end-to-end.
    return ok(res, {
      mode: "mock",
      url: `${env.CLIENT_URL}/checkout/mock?orderId=${order._id}&txn=${payment.transactionId}`,
      transactionId: payment.transactionId,
    });
  })
);

/* Stripe webhook - must be mounted before express.json (see app.ts) */
export async function stripeWebhook(req: any, res: any) {
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).json({ success: false, message: "Stripe webhook is not configured" });
  }
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ success: false, message: `Webhook signature verification failed: ${(err as Error).message}` });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.orderId;
    const transactionId = session.metadata?.transactionId;
    if (orderId && transactionId) {
      try {
        await completePayment({
          orderId,
          transactionId,
          method: "stripe",
          amount: (session.amount_total ?? 0) / 100,
          gatewayResponse: { sessionId: session.id, paymentIntent: String(session.payment_intent) },
        });
      } catch (err) {
        console.error("Webhook fulfilment failed:", err);
      }
    }
  }
  res.json({ received: true });
}

/* Server-side verification after Stripe redirect */
paymentRouter.get(
  "/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = String(req.query.session_id ?? "");
    const orderId = String(req.query.orderId ?? "");
    if (!sessionId || !orderId) throw ApiError.badRequest("session_id and orderId are required");

    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id) throw ApiError.forbidden("Not your order");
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
      transactionId: payment?.transactionId ?? `txn_${randomUUID().replace(/-/g, "")}`,
      method: "stripe",
      amount: (session.amount_total ?? 0) / 100,
      gatewayResponse: { sessionId: session.id },
    });

    ok(res, { orderId: String(updated._id), status: updated.status, paymentStatus: updated.paymentStatus });
  })
);

/* Simulated gateway completion (used only when no Stripe key is configured) */
paymentRouter.post(
  "/mock/complete",
  requireAuth,
  validateBody(z.object({ orderId: z.string().min(1), success: z.boolean().optional().default(true) })),
  asyncHandler(async (req, res) => {
    if (paymentMode === "stripe") throw ApiError.badRequest("Stripe is enabled; use the hosted checkout instead");

    const { orderId, success } = req.body;
    const order = await Order.findById(orderId).lean();
    if (!order) throw ApiError.notFound("Order not found");
    if (String(order.buyerId) !== req.user!.id) throw ApiError.forbidden("Not your order");
    if (order.paymentStatus === "paid") return ok(res, { alreadyPaid: true });

    if (!success) {
      await Payment.updateOne({ orderId, status: "pending" }, { $set: { status: "failed" } });
      throw ApiError.badRequest("Payment was declined by the simulated gateway");
    }

    const pending = await Payment.findOne({ orderId, status: "pending" }).lean();
    const { order: updated } = await completePayment({
      orderId,
      transactionId: pending?.transactionId ?? `txn_${randomUUID().replace(/-/g, "")}`,
      method: "mock",
      amount: order.amount,
      gatewayResponse: { simulated: true, at: new Date().toISOString() },
    });

    ok(res, { orderId: String(updated._id), status: updated.status, paymentStatus: updated.paymentStatus });
  })
);

/* Payment history for the signed-in user (buyer or seller) */
paymentRouter.get(
  "/my",
  requireAuth,
  asyncHandler(async (req, res) => {
    const orders = await Order.find({
      $or: [{ buyerId: req.user!.id }, ...(req.user!.role === "seller" ? [{ sellerId: req.user!.id }] : [])],
    })
      .select("_id")
      .lean();

    const payments = await Payment.find({ orderId: { $in: orders.map((o) => o._id) } })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const populated = await Promise.all(
      payments.map(async (p) => {
        const order = await Order.findById(p.orderId)
          .select("buyerId sellerId status listingId")
          .populate({ path: "listingId", select: "title images" })
          .lean();
        const buyer = order ? await User.findById(order.buyerId).select("name email").lean() : null;
        const seller = order ? await User.findById(order.sellerId).select("name businessName").lean() : null;
        return { ...p, order, buyer, seller };
      })
    );

    ok(res, populated);
  })
);
