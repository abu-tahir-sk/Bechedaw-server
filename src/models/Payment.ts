import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    transactionId: { type: String, required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    method: { type: String, enum: ["stripe", "mock", "sslcommerz"], default: "stripe" },
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
      index: true,
    },
    gatewayResponse: { type: Schema.Types.Mixed, default: {} },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

// At most one successful payment can exist per order.
paymentSchema.index(
  { orderId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "paid" } }
);

export type IPayment = InferSchemaType<typeof paymentSchema>;

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>("Payment", paymentSchema);
