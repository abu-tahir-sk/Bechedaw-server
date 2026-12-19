import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** In-app notifications for listing decisions, seller applications and orders. */
const notificationSchema = new Schema(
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
        "account",
      ],
      default: "account",
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: "" },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

export type INotification = InferSchemaType<typeof notificationSchema>;

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", notificationSchema);
