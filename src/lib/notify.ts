import mongoose from "mongoose";
import { Notification, type INotification } from "../models/Notification";

type NotifyInput = {
  userId: string;
  type?: INotification["type"];
  title: string;
  message: string;
  link?: string;
};

/** Creates an in-app notification document. */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    await Notification.create({
      userId: input.userId,
      type: input.type ?? "account",
      title: input.title,
      message: input.message,
      link: input.link ?? "",
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}

/** Convenience wrapper for Mongo ObjectIds used inside notification links. */
export const id = (value: string | mongoose.Types.ObjectId) => String(value);
